# M2 Downloader Context

**Gathered:** 2026-04-01
**Spec:** `.specs/features/m2-downloader/spec.md`
**Status:** Ready for design & tasks

---

## Feature Boundary

Orquestrar o download simultâneo de centenas de arquivos de vídeo (`.ts`) VSL da Vturb mantendo o Rate Limit em cheque e materializando bytes via stream para o disco.

---

## Implementation Decisions

### Gestão do Limite de Rede (Rate Limit)
- Auto-Tuning responsivo. Se um chunk receber status falso/bloqueio 429, o algoritmo de Retry vai cortar as pernas do pool pela metade para esfriar a CDN antes de tentar voltar a crescer.

### Prioridade de Distribuição de Múltiplos VSLs
- Abordagem híbrida baseada na volumetria da CLI:
  - `> 10 VSLs` -> Opção B (Distribuição Paralela). Divide a banda entre os links para progresso uniforme.
  - `<= 10 VSLs` -> Opção A (Foco Sequencial). Dedica o Pool massivamente a 1 vídeo até fechá-lo, entregando M3/merge mais rápido.

### Ordem de Refatoração (Débito da M1 Puppeteer)
- A refatoração foi escolhida primeiro. Mesclar o JSON e TS num único browser de forma cirúrgica. Já foi realizada durante essa deliberação de contexo e o código fonte corrigido sem overengineering.

---

## Specific References
Nenhuma - foco no comportamento interno da API NodeJS (Streams puro e HTTP Core robusto).

---

## Deferred Ideas
Nenhuma - discussão guiou o núcleo de rede estritamente atado ao Downloader.
