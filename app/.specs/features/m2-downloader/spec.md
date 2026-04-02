# M2 Downloader Specification

## Problem Statement
Nós já descobrimos o `accountId` e `mediaId` (M1), porém não sabemos a quantidade exata de chunks que um VSL da Vturb tem. Além disso, precisamos baixar o vídeo numa velocidade descente, mas a CDN de streaming dá blocos (Rate Limiting HTTP 429) e IP bans se bombardeada cegamente numa execução assíncrona bruta. Precisamos agir feito um software inteligente sob stress operando com buffers e chunks.

## Goals
- [ ] Mapear o último arquivo de chunk usando Busca Binária (HTTP HEAD).
- [ ] Orquestrar centenas de requests de forma global controlada, sem estressar a Cloudflare/CDN.
- [ ] Salvar buffers usando HTTPS Streams Nativas para não onerar Heap Memory Allocation.

## Out of Scope
| Feature | Reason |
| --- | --- |
| Concatenação de Vídeos (.ts -> .mp4) | Pertence a fase final M3. M2 apenas salva os arquivos segmentados. |
| Progress Bar UI e Painel | Pertence a M3 (Polimento Visual). |

---

## User Stories

### P1: Pool Manager Inteligente ⭐ MVP
**User Story**: Como script CLI, preciso respeitar 16 threads HTTP de conexão simultâneas so that meu IP e a infra não sofram retaliação 429 da Cloudflare.
**Why P1**: Vital para baixar longas listas sem estourar memory leaks ou drop connections cegos.

**Acceptance Criteria**:
1. WHEN um job de download é agendado THEN system SHALL segurá-lo se a concurrency global de 16 já estiver em demanda atual.
2. WHEN houver um limit 429 THEN system SHALL acionar Retries de Auto-Tuning sem derrubar tudo.

### P1: Stream Pipeline para Disco ⭐ MVP
**User Story**: Como sistema base, quero ligar as chamadas HTTPS em FS `createWriteStream` so that o script possua um comportamento de pipeline performático.
**Why P1**: NodeJS irá crashar em Heap memory se usarmos buffers carregados.

**Acceptance Criteria**:
1. WHEN baixar `.ts` THEN system SHALL repassar o body bytes via `on('data')` para fs.
2. WHEN o socket de rede romper THEN system SHALL descartar zumbis file handles e reiniciar a request por completo a partir do Retry.

### P2: Discoverer por Busca Binária
**User Story**: Como núcleo extrator preciso descobrir o chunk final N so that eu evite downloads cegos recebendo status 404 seguidos.

**Acceptance Criteria**:
1. WHEN injetado um target `.ts` THEN system SHALL fazer busca binária (1, 2, 4.. vs Min Max limites) com `HEAD`.
2. WHEN chegar onde Status Code 200 muda pra 403 THEN system SHALL retornar a contagem final.

---

## Requirement Traceability

| Requirement ID | Story       | Phase  | Status  |
| -------------- | ----------- | ------ | ------- |
| POOL-01        | P1: Pool    | Tasks  | Pending |
| PIPL-01        | P1: Stream  | Tasks  | Pending |
| DISC-01        | P2: Discover| Tasks  | Pending |

## Success Criteria
- [ ] Baixa centenas de TS com estabilidade global na RAM (<40MB) devido a limitação nativa do pool.
- [ ] Consegue achar o total de uma VSL via Busca Binária com menos de 15 fetchs na rede.
