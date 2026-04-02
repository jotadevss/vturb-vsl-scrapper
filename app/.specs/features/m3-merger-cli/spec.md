# M3 Merger & CLI Completa Specification

## Problem Statement
Os segmentos `.ts` baixados pela M2 estão espalhados em pastas individuais por mediaId, exigindo merge manual via ffmpeg. Além disso, a CLI atual imprime logs lineares sem feedback visual de progresso, velocidade ou ETA — tornando o acompanhamento de downloads longos (centenas de segmentos × múltiplas VSLs) opaco e frustrante para o operador.

## Goals
- [ ] Concatenar automaticamente todos os segmentos `.ts` de cada VSL em um único `.mp4` via ffmpeg (zero re-encode).
- [ ] Exibir progresso visual profissional com barras individuais por VSL e barra global do batch.
- [ ] Limpar arquivos temporários (`.ts` + pastas) automaticamente após merge bem-sucedido.
- [ ] Validar presença do ffmpeg antes de iniciar o pipeline.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Download automático do ffmpeg binary | Complexidade de cross-platform deployment desproporcional ao MVP. |
| Re-encoding (transcodificação) | Os `.ts` da Vturb são uniformes (H.264+AAC), concat copy é suficiente. |
| Seleção de resolução (360p/720p/1080p) | Pertence a Future Considerations do Roadmap. |
| Flag `--keep-segments` | Decisão do usuário: sempre deletar .ts após merge. |
| GUI/Web Interface | Pertence a Future Considerations do Roadmap. |

---

## User Stories

### P1: Merge Automático via ffmpeg ⭐ MVP

**User Story**: Como operador CLI, quero que os segmentos `.ts` de cada VSL sejam automaticamente concatenados em um `.mp4` so that eu não precise executar comandos ffmpeg manualmente para cada vídeo.

**Why P1**: Sem merge, o output da ferramenta são centenas de arquivos `.ts` inutilizáveis isoladamente.

**Acceptance Criteria**:
1. WHEN o download de todos segmentos de uma VSL finalizar com sucesso THEN system SHALL gerar um arquivo `list.txt` ordenado (`file 'segment_0.ts'\nfile 'segment_1.ts'\n...`) na pasta temporária.
2. WHEN o `list.txt` estiver pronto THEN system SHALL executar `ffmpeg -f concat -safe 0 -i list.txt -c copy {output}.mp4` produzindo o arquivo final.
3. WHEN o merge finalizar com exit code 0 THEN system SHALL verificar que o `.mp4` existe e tem tamanho > 0 bytes.
4. WHEN o merge falhar (exit code ≠ 0) THEN system SHALL tentar fallback via `ffmpeg -i "concat:seg0.ts|seg1.ts|..." -c copy {output}.mp4`.
5. WHEN ambos os métodos falharem THEN system SHALL manter os `.ts` intactos e logar erro detalhado com o stderr do ffmpeg.

**Independent Test**: Executar com 1 URL válida e verificar que `./downloads/video_1.mp4` é gerado e reproduzível.

---

### P1: Validação do ffmpeg ⭐ MVP

**User Story**: Como operador CLI, quero que o sistema verifique se ffmpeg está disponível antes de iniciar qualquer download so that eu não descubra a ausência do ffmpeg somente após esperar 10 minutos de download.

**Why P1**: Fail-fast antes de consumir banda e tempo.

**Acceptance Criteria**:
1. WHEN o script iniciar THEN system SHALL executar `ffmpeg -version` e verificar exit code 0.
2. WHEN ffmpeg não for encontrado no PATH THEN system SHALL interromper a execução com mensagem clara: `"ffmpeg não encontrado no PATH. Instale em: https://ffmpeg.org/download.html"`.
3. WHEN ffmpeg estiver disponível THEN system SHALL logar a versão detectada e prosseguir normalmente.

**Independent Test**: Renomear/remover ffmpeg do PATH temporariamente e verificar que o script aborta com mensagem correta.

---

### P1: Cleanup Automático ⭐ MVP

**User Story**: Como operador CLI, quero que os arquivos temporários (`.ts` e pastas de segmentos) sejam deletados automaticamente após merge so that o disco não acumule gigabytes de segmentos inúteis.

**Why P1**: Cada VSL gera centenas de `.ts` que ocupam o dobro do espaço (segmentos + mp4 final) se não limpos.

**Acceptance Criteria**:
1. WHEN o merge de uma VSL finalizar com sucesso (`.mp4` verificado) THEN system SHALL deletar recursivamente a pasta `./downloads/{mediaId}/` com todos os `.ts` e `list.txt`.
2. WHEN o merge de uma VSL falhar THEN system SHALL reter a pasta `./downloads/{mediaId}/` intacta e avisar o usuário.
3. WHEN a deleção falhar (permissão, lock) THEN system SHALL logar warning e continuar o pipeline sem interromper.

**Independent Test**: Após execução completa, verificar que `./downloads/` contém apenas `.mp4`s e nenhuma subpasta.

---

### P2: Barras de Progresso Visual

**User Story**: Como operador CLI, quero visualizar o progresso de cada VSL e do batch total em barras visuais so that eu saiba quanto tempo falta e qual a velocidade de download.

**Why P2**: Essencial para UX, mas o pipeline funciona sem ele (logs textuais existem na M2).

**Acceptance Criteria**:
1. WHEN o download de uma VSL iniciar THEN system SHALL exibir uma barra de progresso individual com: `[nome] [████░░░░] 45% | 2.3 MB/s | ETA 32s`.
2. WHEN múltiplas VSLs estiverem ativas (modo paralelo) THEN system SHALL exibir uma barra por VSL empilhadas verticalmente (estilo Docker layers).
3. WHEN qualquer segmento for baixado THEN system SHALL atualizar a barra global mostrando progresso do batch total.
4. WHEN uma VSL completar o download THEN system SHALL transicionar sua barra para status de merge: `[nome] ■ Merging...` e depois `[nome] ● Complete`.
5. WHEN o batch inteiro finalizar THEN system SHALL exibir resumo final com total baixado, tempo gasto e erros.

**Independent Test**: Executar com 2+ URLs e verificar visualmente que as barras atualizam sem screen tearing.

---

### P2: Métricas de Performance (Speed, Size, ETA)

**User Story**: Como operador CLI, quero ver velocidade atual (MB/s), tamanho total e tempo estimado so that eu possa avaliar a qualidade da conexão e planejar meu tempo.

**Why P2**: Feedback informativo que complementa a barra de progresso.

**Acceptance Criteria**:
1. WHEN segmentos estiverem sendo baixados THEN system SHALL calcular velocidade instantânea (bytes baixados nos últimos 2s / 2).
2. WHEN a velocidade for calculada THEN system SHALL estimar ETA baseado em (segmentos restantes × tamanho médio por segmento / velocidade atual).
3. WHEN o download finalizar THEN system SHALL exibir tamanho total do `.mp4` resultante em formato human-readable (KB/MB/GB).

**Independent Test**: Verificar que Speed e ETA são exibidos na barra e que ETA diminui conforme o progresso avança.

---

## Edge Cases

- WHEN uma VSL tiver apenas 1 segmento THEN system SHALL ainda gerar o `.mp4` via ffmpeg (concat de 1 item).
- WHEN todos os segmentos de uma VSL falharem no download THEN system SHALL pular o merge e reportar falha total.
- WHEN o disco ficar sem espaço durante o merge THEN system SHALL capturar o erro do ffmpeg e logar mensagem amigável.
- WHEN a lista de URLs na CLI estiver vazia THEN system SHALL exibir usage help e sair com code 1.
- WHEN ffmpeg produzir um `.mp4` de 0 bytes THEN system SHALL tratar como falha de merge e reter os `.ts`.
- WHEN o terminal não suportar ANSI (pipe, CI) THEN system SHALL degradar graciosamente para logs textuais simples.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| MRGR-01 | P1: Merge Automático | Specify | Pending |
| MRGR-02 | P1: Merge Automático (fallback) | Specify | Pending |
| FFMP-01 | P1: Validação ffmpeg | Specify | Pending |
| CLEN-01 | P1: Cleanup Automático | Specify | Pending |
| PROG-01 | P2: Barras de Progresso | Specify | Pending |
| PROG-02 | P2: Métricas Performance | Specify | Pending |

**Coverage:** 6 total, 0 mapped to tasks, 6 unmapped ⚠️

---

## Success Criteria
- [ ] Executar `node download.js url1 url2` produz `./downloads/video_1.mp4` e `./downloads/video_2.mp4` sem intervenção manual.
- [ ] Nenhum `.ts` ou subpasta residual em `./downloads/` após execução bem-sucedida.
- [ ] Barras de progresso atualizam sem flickering nem tearing no terminal Windows (PowerShell/CMD).
- [ ] O pipeline completo (download + merge + cleanup) conclui sem crash em VSLs com 100+ segmentos.
