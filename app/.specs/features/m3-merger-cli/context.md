# M3 Merger & CLI Context

**Gathered:** 2026-04-01
**Spec:** `.specs/features/m3-merger-cli/spec.md`
**Status:** Ready for spec review

---

## Feature Boundary

Concatenar os segmentos `.ts` baixados na M2 em arquivos `.mp4` finais via ffmpeg, exibir progresso visual profissional na CLI durante download e merge, e limpar arquivos temporários automaticamente.

---

## Implementation Decisions

### Estratégia de Merge (ffmpeg)
- Usar `concat demuxer` (`ffmpeg -f concat -i list.txt -c copy output.mp4`) como abordagem primária. Zero re-encode, performance máxima.
- Os `.ts` da Vturb são HLS standard (H.264 + AAC) com codec uniforme — concat demuxer é seguro.
- Guard de fallback: se o concat demuxer falhar, tentar re-mux via `ffmpeg -i "concat:seg0|seg1|..." -c copy`.

### Dependência ffmpeg
- Assumir ffmpeg instalado no PATH do sistema.
- Na execução, verificar se `ffmpeg` é acessível via `which`/`where`. Se não encontrado, emitir erro claro com instrução de instalação (link para ffmpeg.org).
- Não implementar download automático do binary neste momento — complexidade de cross-platform deployment é desproporcional ao escopo MVP.

### CLI Progress Visual
- **Global bar**: Uma barra de progresso geral mostrando o avanço total do batch.
- **Multi-bar por VSL**: Uma barra individual por cada VSL sendo processada, estilo Docker pull layers.
- **Sem emojis**: Usar ícones técnicos Unicode (`▸`, `■`, `●`, `█`, `░`, `─`, `│`) para visual profissional.
- **Lib**: Usar `cli-progress` (npm) para multi-bar — leve (~15KB), estável, API simples.
- **Leveza**: Sem screen tearing nem conteúdo repartido. Usar `\r` e ANSI escape codes controlados.

### Output e Nomenclatura
- Arquivo final: `./downloads/video_{index}.mp4` (flat, 1-indexed conforme ordem da CLI).
- Estrutura flat — sem subpastas por mediaId no resultado final.
- Pasta temporária de segmentos `./downloads/{mediaId}/` é criada durante download e deletada após merge.

### Cleanup Automático
- Sempre deletar `.ts` e a pasta temporária `{mediaId}/` após merge bem-sucedido.
- Sem flag `--keep-segments`, sem prompt interativo.
- Se o merge falhar, manter os `.ts` intactos e avisar o usuário.

---

## Specific References
Nenhuma referência externa — decisões baseadas em comportamento padrão do ffmpeg e boas práticas de CLI Node.js.

---

## Deferred Ideas
Nenhuma — discussão manteve-se dentro do escopo da feature.
