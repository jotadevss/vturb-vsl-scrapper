# Tasks: M3 Merger & CLI Completa

**Spec**: `.specs/features/m3-merger-cli/spec.md`
**Context**: `.specs/features/m3-merger-cli/context.md`
**Status**: Draft

---

## Execution Plan

### Phase 0: Débito Técnico M2 (Sequential)
Corrigir finding crítico do Code Review antes de construir sobre o pipeline.

```
T0
```

### Phase 1: Foundation — ffmpeg & Merger (Sequential)
Módulos base que não dependem de UI.

```
T1 → T2 → T3 → T4
```

### Phase 2: CLI Progress — Visual Layer (Sequential)
Depende da lib `cli-progress` instalada (T5), depois compõe a UI.

```
T5 → T6 → T7
```

### Phase 3: Integração e Orquestração (Sequential)
Conectar tudo no pipeline master, substituindo logs antigos.

```
T4, T7 → T8 → T9 → T10
```

---

## Parallel Execution Map

```
Phase 0:
  T0 (fix cleanup guard)

Phase 1 (Sequential):             Phase 2 (Parallel OK após T0):
  T1 → T2 → T3 → T4                T5 → T6 → T7
                     \              /
                      \            /
Phase 3 (Sequential):  \          /
                        T8 → T9 → T10
```

Fases 1 e 2 podem rodar em paralelo entre si (módulos independentes).
Fase 3 depende de ambas estarem completas.

---

## Task Breakdown

### T0: Fix Cleanup Guard no Downloader (Débito M2 F-06)

**What**: Adicionar flag `settled` no Promise constructor de `downloadSegment` para prevenir double-call de `cleanupAndReject`.
**Where**: `lib/downloader.js` (modify)
**Depends on**: None
**Reuses**: Padrão existente em `downloader.js`
**Requirement**: PIPL-01 (M2)

**Done when**:
- [x] Flag `let settled = false` no escopo do Promise constructor
- [x] `cleanupAndReject` checa `if (settled) return` antes de executar
- [x] `resolve` também seta `settled = true`
- [x] Sem mudança funcional — apenas guard defensivo

**Verify**: `node test_pool.js` continua passando. Pipeline E2E sem regressão.

---

### T1: Módulo de Validação ffmpeg

**What**: Criar função `ensureFfmpeg()` que verifica presença do ffmpeg no PATH e retorna a versão ou lança erro fatal.
**Where**: `lib/ffmpeg.js` (novo)
**Depends on**: None
**Requirement**: FFMP-01

**Done when**:
- [x] Função `ensureFfmpeg()` executa `ffmpeg -version` via `child_process.execFile`
- [x] Retorna string da versão (ex: `"ffmpeg version 6.1.1"`) em caso de sucesso
- [x] Lança `Error` com mensagem clara incluindo link de download se ffmpeg não encontrado
- [x] Timeout de 5s para evitar hang em edge cases

**Verify**: Executar `node -e "require('./lib/ffmpeg').ensureFfmpeg().then(console.log).catch(console.error)"` — deve imprimir a versão.

---

### T2: Gerador de Concat List

**What**: Criar função `generateConcatList(segmentDir, segmentCount)` que gera o arquivo `list.txt` para o ffmpeg concat demuxer.
**Where**: `lib/ffmpeg.js` (append)
**Depends on**: T1 (mesmo arquivo)
**Requirement**: MRGR-01

**Done when**:
- [x] Gera arquivo `list.txt` dentro de `segmentDir` com formato `file 'segment_0.ts'\nfile 'segment_1.ts'\n...`
- [x] Ordena por index numérico (0, 1, 2...) não alfabético
- [x] Retorna o path absoluto do `list.txt` gerado
- [x] Usa `fs.writeFileSync` (operação rápida, sem necessidade de stream)

**Verify**: Gerar list.txt para pasta com 5 segmentos e conferir conteúdo correto.

---

### T3: Função de Merge (concat demuxer + fallback)

**What**: Criar função `mergeSegments(listPath, outputPath)` que executa ffmpeg concat e verifica o resultado.
**Where**: `lib/ffmpeg.js` (append)
**Depends on**: T2
**Requirement**: MRGR-01, MRGR-02

**Done when**:
- [x] Tenta concat demuxer: `ffmpeg -f concat -safe 0 -i list.txt -c copy output.mp4`
- [x] Verifica exit code 0 e que o `.mp4` tem tamanho > 0 bytes
- [x] Se falhar, tenta fallback: `ffmpeg -i "concat:seg0.ts|seg1.ts|..." -c copy output.mp4`
- [x] Retorna `{ success: boolean, outputPath: string, error?: string }`
- [x] Captura stderr do ffmpeg para diagnóstico em caso de falha
- [x] Usa `child_process.execFile` com timeout de 120s

**Verify**: Executar merge de segmentos `.ts` reais baixados na M2 e confirmar que o `.mp4` é reproduzível.

---

### T4: Função de Cleanup

**What**: Criar função `cleanupSegments(segmentDir)` que deleta recursivamente a pasta de segmentos.
**Where**: `lib/ffmpeg.js` (append)
**Depends on**: T3 (logicamente — cleanup só roda pós-merge)
**Requirement**: CLEN-01

**Done when**:
- [x] Deleta recursivamente `segmentDir` com `fs.promises.rm(dir, { recursive: true, force: true })`
- [x] Retorna `true` em sucesso, `false` em falha (não lança exceção)
- [x] Loga warning via `console.warn` se a deleção falhar (permissão/lock)
- [x] Nunca interrompe o pipeline — falha de cleanup é non-fatal

**Verify**: Criar pasta temp com segmentos dummy, executar cleanup, confirmar que a pasta não existe mais.

---

### T5: Instalação e Setup `cli-progress`

**What**: Instalar dependência `cli-progress` e criar módulo de configuração de barras.
**Where**: `package.json` (modify) + `lib/progress.js` (novo)
**Depends on**: None
**Requirement**: PROG-01

**Done when**:
- [x] `npm install cli-progress` executado com sucesso
- [x] `lib/progress.js` exporta factory function `createProgressTracker(totalVsls)`
- [x] Configuração da `MultiBar` com formato customizado usando ícones técnicos (`▸`, `█`, `░`, `■`, `●`)
- [x] Sem emojis em nenhum ponto do output

**Verify**: `node -e "require('./lib/progress')"` importa sem erros.

---

### T6: Tracker de Bytes e Cálculo de Métricas

**What**: Implementar classe `MetricsTracker` que calcula Speed (MB/s), ETA e Size em tempo real.
**Where**: `lib/progress.js` (append)
**Depends on**: T5 (mesmo arquivo)
**Requirement**: PROG-02

**Done when**:
- [x] Método `trackBytes(byteCount)` acumula bytes e timestamps
- [x] Método `getSpeed()` retorna velocidade instantânea (bytes nos últimos 2s / 2), formatado em KB/s ou MB/s
- [x] Método `getETA(remainingSegments, avgSegmentSize)` retorna ETA em formato human-readable (ex: `"1m 23s"`)
- [x] Método `getTotalSize()` retorna tamanho acumulado em formato human-readable (KB/MB/GB)
- [x] Sem dependências externas — cálculos puros

**Verify**: Criar teste inline alimentando bytes simulados e conferindo output de speed/ETA.

---

### T7: Integração Multi-Bar por VSL + Barra Global

**What**: Criar funções de controle que criam/atualizam/finalizam barras individuais por VSL e barra global do batch.
**Where**: `lib/progress.js` (append)
**Depends on**: T5, T6
**Requirement**: PROG-01, PROG-02

**Done when**:
- [x] `addVslBar(name, totalSegments)` cria barra individual formatada: `[nome] [████░░░░] 45% | 2.3 MB/s | ETA 32s`
- [x] `updateVslBar(barId, completedSegments, metrics)` atualiza barra específica
- [x] `setVslComplete(barId)` transiciona barra para `[nome] ● Complete`
- [x] `setVslMerging(barId)` transiciona barra para `[nome] ■ Merging...`
- [x] `updateGlobalBar(totalCompleted, totalSegments)` atualiza progresso do batch
- [x] Degradação graceful: se `!process.stdout.isTTY`, fallback para `console.log` simples

**Verify**: Executar demo com 3 barras simuladas — visual limpo, sem flickering.

---

### T8: Rewrite do Pipeline Master — Integração Progress + Merge

**What**: Refatorar `processVsl()` em `download.js` para usar o progress tracker e chamar merge + cleanup após download.
**Where**: `download.js` (modify)
**Depends on**: T4, T7
**Reuses**: `processVsl()` existente
**Requirement**: MRGR-01, CLEN-01, PROG-01

**Done when**:
- [x] `processVsl()` cria barra individual via `addVslBar()`
- [x] Cada segmento baixado atualiza a barra via `updateVslBar()` com métricas de speed
- [x] Após downloads, transiciona para `■ Merging...` e chama `generateConcatList` + `mergeSegments`
- [x] Após merge bem-sucedido, chama `cleanupSegments` e transiciona para `● Complete`
- [x] Output final: `./downloads/video_{index}.mp4` (flat, 1-indexed)
- [x] Remover logs antigos com emojis (`console.log` com 🔍, ⬇️, 🏁, etc.) — substituir por progress bars

**Verify**: `node download.js <url>` gera `./downloads/video_1.mp4`, sem `.ts` residual, com barras visíveis.

---

### T9: Fail-Fast do ffmpeg no Entry Point

**What**: Adicionar chamada `ensureFfmpeg()` no início de `main()` antes de qualquer processamento.
**Where**: `download.js` (modify — topo do `main()`)
**Depends on**: T1, T8
**Requirement**: FFMP-01

**Done when**:
- [x] `main()` chama `await ensureFfmpeg()` como primeira operação
- [x] Se falhar, imprime erro e sai com `process.exit(1)`
- [x] Se sucesso, loga versão do ffmpeg detectada
- [x] Nenhum download inicia se ffmpeg não estiver disponível

**Verify**: Testar com ffmpeg no PATH (sucesso) e sem ffmpeg (erro claro + exit 1).

---

### T10: Resumo Final e ANSI Graceful Degradation

**What**: Reescrever o bloco de resumo final do batch e adicionar fallback para terminais sem ANSI.
**Where**: `download.js` (modify — final do `main()`)
**Depends on**: T8, T9
**Requirement**: PROG-01

**Done when**:
- [ ] Resumo final exibe: total de VSLs, segmentos baixados, erros, tamanho total, tempo total
- [ ] Formatação com ícones técnicos (`▸`, `─`, `│`) sem emojis
- [ ] Se `!process.stdout.isTTY`, todo o progress system usa `console.log` flat (sem ANSI escapes)
- [ ] Exit code 0 se todas VSLs OK, 1 se alguma falhou

**Verify**: Executar pipeline completo com 1+ URLs. Verificar resumo limpo no terminal. Testar com `| cat` para simular pipe (sem TTY).

---

## Task Granularity Check

| Task | Scope | Files | Status |
| --- | --- | --- | --- |
| T0: Cleanup guard downloader | 1 guard pattern | 1 | ✅ Done |
| T1: Validação ffmpeg | 1 função | 1 (novo) | ✅ Granular |
| T2: Concat list generator | 1 função | 1 | ✅ Done |
| T3: Merge function | 1 função (2 strategies) | 1 | ✅ Done |
| T4: Cleanup function | 1 função | 1 | ✅ Done |
| T5: cli-progress setup | 1 install + 1 factory | 1 (novo) | ✅ Done |
| T6: Metrics tracker | 1 classe | 1 | ✅ Done |
| T7: Multi-bar integration | 5 controller funcs | 1 | ✅ Done |
| T8: Pipeline master rewrite | 1 função refactor | 1 | ✅ Done |
| T9: Fail-fast entry point | 3 linhas | 1 | ✅ Done |
| T10: Resumo final + degradation | 1 bloco | 1 | ✅ Granular |
