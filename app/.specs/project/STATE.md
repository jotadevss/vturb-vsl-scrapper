# State

**Last Updated:** 2026-04-02T01:19:00Z
**Current Work:** MVP v1 VALIDATED — Stress Test PASSED: 14/14 URLs (5.76 GB, 13m32s).

---

## Recent Decisions (Last 60 days)

### AD-008: Extractor CDN Validation Gate (2026-04-01)
**Decision:** Após regex extrair IDs, validar `segment_0.ts` contra a CDN antes de aceitar. Se retornar 403, fallback automático para Puppeteer.
**Reason:** O regex pode encontrar o player ID em vez do media ID. Sem validação, o pipeline avançava para discovery e falhava com erro genérico "segment_0 não encontrado", sem chance de recovery.
**Impact:** `extractIds()` em `download.js` agora faz HEAD request de validação entre regex e discovery. Custo: +1 HEAD request por VSL (~50ms). Benefício: 100% das URLs agora fazem fallback automático quando o regex extrai o ID errado.

### AD-007: Player ID ≠ Media ID — Extrator deve priorizar CDN URL (2026-04-01)
**Decision:** O regex extrator deve SEMPRE baixar o `player.js` e buscar o pattern `cdn.converteai.net/{accountId}/{mediaId}` no corpo JS, em vez de usar o ID do path da URL do player.js.
**Reason:** Investigação de 14 URLs reais revelou que o ID na URL do player.js (`/players/{playerId}/player.js`) é o **Player ID**, que frequentemente difere do **Media ID** usado nos segmentos da CDN. Em 10 de 14 URLs testadas, o Player ID ≠ Media ID. Padrão anterior (extrair do path URL) falhava em ~70% dos casos reais.
**Trade-off:** Sempre baixar o player.js adiciona ~200ms ao fast path. Benefício compensatório: taxa de sucesso saltou de 4/14 para 14/14.
**Impact:** `lib/extractor.js` refatorado com cascata de 4 estratégias: CDN URL > config mediaId > URL path fallback > generic hex. Puppeteer também ganhou interceptação de response body de player.js.

### AD-006: M3 Code Review Gate (2026-04-01)
**Decision:** Realizar Code Review formal pós-M3 antes de marcar o MVP como entregue.
**Reason:** Manter consistência com o padrão AD-005 (Code Review entre milestones).
**Impact:** CODE_REVIEW.md gerado para M3. Findings alimentam Deferred Ideas para futuras iterações.

### AD-005: Code Review Gate Between Milestones (2026-04-01)
**Decision:** Implementar Code Review formal entre milestones antes de avançar no Roadmap.
**Reason:** Garante rastreabilidade de qualidade e documenta débito técnico consciente.
**Impact:** Cada milestone recebe um CODE_REVIEW.md antes da transição.

### AD-004: Refatoração Cirúrgica M1 Puppeteer (2026-04-01)
**Decision:** Mesclar os fallbacks T3 e T4 em um único interceptor via Puppeteer resolvendo os bugs críticos do requestGet nativo.
**Reason:** Economia radical de CPU/RAM (200MB+ a menos) sem overengineering. O usuário aprovou limpar a casa antes de construir o piso 2.
**Impact:** `lib/extractor.js` unificado.

### AD-003: Estratégia de Concorrência Híbrida para VSLs (2026-04-01)
**Decision:** Para > 10 VSLs processados na CLI faremos distribuição paralela, para <= 10 usaremos foco sequencial dividindo a capacidade do Pool Global num único vídeo.
**Reason:** Balanceia throughput quando há extrema demanda versus otimização de completude.
**Impact:** `download.js` e a abstração do Pooling precisarão inspecionar a flag/args da CLI antes do stream.

### AD-002: Pool Global Auto-Tuning (2026-04-01)
**Decision:** Optado por Pool Global (Max 16) com retração de limite dinâmico (Auto-Tuning) se ocorrer Status 429.
**Reason:** Máximo respeito a restrições de rede evitando IP ban na Vturb.
**Impact:** O limitador customizado de concorrência deverá ter lógica de `catch -> check 429 -> cut connections`.

### AD-001: Stream vs Buffer API (2026-04-01)
**Decision:** Usar apenas API `stream.pipeline` unida ao node nativo `https` module.
**Reason:** Performance no memory buffer e prevenção de stack overflow nas chunks baixadas.
**Trade-off:** Programação com streams é imperativa e difícil de inspecionar per-byte progress log via node.
**Impact:** O logger precisará somar `chunk.length` dinamicamente no event handler da writable stream sem perder referência da UI.

---

## Active Blockers
Nenhum blocker ativo.

---

## Lessons Learned

### L-005: Sites com "Player Swap" dinâmico requerem Puppeteer response interception (2026-04-01)
**Context:** URL5 (sugarharmon7.online) carrega um player.js decoy na página HTML, e um script customizado (`MXWkcc7452949.js`) faz swap do player ID dinamicamente, carregando um segundo player.js com o mediaId real.
**Problem:** Nenhuma estratégia regex consegue capturar o mediaId porque ele só aparece em runtime, no segundo player.js carregado via JS dinâmico.
**Solution:** Puppeteer agora intercepta **responses** (não só requests) de todos os `player.js` carregados, buscando CDN URL patterns no corpo. Isso captura o segundo player.js que o script dinâmico injeta.
**Prevents:** Falha em sites que usam A/B testing de players ou scripts customizados que swapam o player em runtime.
**Key Insight:** `page.on('response')` + `res.text()` no Puppeteer permite analisar o conteúdo de scripts carregados sem precisar esperar o vídeo iniciar streaming.

### L-004: Player ID da URL ≠ Media ID dos segmentos — Causa raiz dos 403 (2026-04-01)
**Context:** Stress test com 14 URLs reais. 10 de 14 falhavam com 403 no `segment_0.ts` apesar do extrator regex encontrar accountId + mediaId "corretamente".
**Problem:** A URL do player.js (`/players/{id}/player.js`) contém o **Player ID** (identificador do player/embed), não o **Media ID** (identificador do vídeo na CDN). Exemplo concreto:
  - Player URL ID: `6983e98bd7340be95724e23d` → CDN retorna 403
  - CDN URL no player.js body: `6983e51f43a99bf06873465b` → CDN retorna 200
**Root Cause:** O extrator original (M1) priorizava o ID da URL por ser mais rápido (sem precisar baixar o player.js). Funcionava para as primeiras URLs testadas (onde Player ID === Media ID por coincidência), mas falhava em ~70% dos vídeos reais.
**Solution:** Refatoração completa do `extractViaRegex()` — Strategy cascade:
  1. `regex_cdn`: Busca `cdn.converteai.net/{account}/{mediaId}` no corpo do player.js (resolve 90%+)
  2. `regex_config`: Busca `mediaId:` / `video_id:` assignments no JS
  3. `regex_url_fallback`: Usa ID da URL como último recurso
  4. `regex_generic`: Qualquer hex-24 no JS
**Prevents:** Falha silenciosa na extração onde IDs "válidos" não correspondem ao vídeo real. O pipeline agora valida contra a CDN antes de aceitar.

### L-003: Promise.all + Pool rejections crasham Node v22 (2026-04-01)
**Context:** Stress test com 14 URLs no modo paralelo (>10 threshold).
**Problem:** `Promise.all` faz short-circuit no primeiro reject. Rejects subsequentes das Promises do PoolManager se tornam "unhandled rejections" que Node v22 trata como crashes fatais.
**Solution:** Substituir `Promise.all` por `Promise.allSettled` no `runParallel()`. Envolver `processVsl` em safety-catch top-level. Adicionar `process.on('unhandledRejection')` como global fallback.
**Prevents:** Crash total do batch quando múltiplas VSLs falham em paralelo.

### L-002: MetricsTracker precisa de window temporal bounded (2026-04-01)
**Context:** Implementação do cálculo de speed/ETA para barras de progresso.
**Problem:** Samples sem pruning causariam memory leak linear com o número de segmentos.
**Solution:** Manter window de 3s com pruning automático via `shift()` em `trackBytes()`.
**Prevents:** Memory leak em downloads longos (vídeos com 500+ segmentos).

### L-001: Streams Network + File System exigem Cleanup Guards (2026-04-01)
**Context:** M2 Code Review identificou que `cleanupAndReject` no downloader pode ser chamado duas vezes em race conditions (error + pipeline failure simultâneos).
**Problem:** Double-call ao reject via `fs.unlink` duplicado sem guard.
**Solution:** Adicionar flag `settled` no Promise constructor. Corrigida no T0 da M3.
**Prevents:** Potenciais file handle leaks ou logs confusos em cenários de falha.

---

## Quick Tasks Completed

| #   | Description              | Date       | Commit | Status  |
| --- | ------------------------ | ---------- | ------ | ------- |
| 001 | Refatorar lib/extractor  | 2026-04-01 | N/A    | ✅ Done |

---

## Deferred Ideas
- [ ] Implementar a capacidade custom do limitador de concorrência global passando flags na CLI (Ex: `--max-pool=30`)
- [ ] Retry com backoff exponencial por segmento individual (max 3 tentativas) — Capturado durante: M2 Code Review (F-07)
- [ ] Ramp-up gradual do Pool após recovery de 429 — Capturado durante: M2 Code Review (F-01)
- [ ] Rotear HEAD requests do Discoverer pelo Pool Global — Capturado durante: M2 Code Review (F-11)
- [ ] Flag `--verbose` na CLI para log detalhado de erros por segmento — Capturado durante: M2 Code Review (F-10)
- [ ] Deduplicate speed window calculation em MetricsTracker (getSpeed/getETA compartilham lógica) — Capturado durante: M3 Code Review
- [ ] User-Agent rotation e fingerprint avoidance — Capturado durante: M3 Code Review
- [ ] Validar URLs de entrada com URL parser antes de iniciar o pipeline — Capturado durante: M3 Code Review
- [x] ~~Investigar signed URLs / token-based CDN protection para vídeos com 403 em segment_0~~ — **RESOLVIDO:** A causa dos 403 era Player ID ≠ Media ID, não proteção por token (L-004)
- [ ] HLS manifest parser (.m3u8) para suportar URLs diretas de CDN e resoluções variáveis — Capturado durante: Stress Test 14-URL

---

## Todos
- [x] Criar .specs/features/m3-merger-cli/spec.md (Specify Phase)
- [x] Discutir gray areas do M3 com o usuário
- [x] Resolver débito técnico F-06 (cleanup guard no downloader) antes de implementar M3
- [x] Implementar M3 Tasks T0-T10
- [x] Revisar CODE_REVIEW M3 e priorizar findings para próxima iteração
- [x] Stress test 14 URLs — corrigir falhas de extração
- [x] Fix: Player ID ≠ Media ID no extrator (L-004, AD-007)
- [x] Fix: Promise.all crash no modo paralelo (L-003)
- [x] Fix: Redirect cap no requestGet (F-02 Code Review)

---

## Stress Test Results (2026-04-01)

### Run 1 (Pre-fix): 4/14 SUCCESS
- Crash em modo paralelo (Promise.all unhandled rejection)
- 10 URLs falhavam com 403 no segment_0 (Player ID ≠ Media ID)

### Run 2 (Post-fix): 14/14 SUCCESS ✅
| # | URL | Strategy | Size |
|---|---|---|---|
| 1 | getglycopezil.com | regex_cdn | 262 MB |
| 2 | triicksforhealth.com/l3 | regex_cdn | 521 MB |
| 3 | triicksforhealth.com/l2 | regex_cdn | 524 MB |
| 4 | triicksforhealth.com/l4 | regex_cdn | 520 MB |
| 5 | sugarharmon7.online | regex→403→puppeteer_playerjs_cdn | 476 MB |
| 6 | neuromax3fr.online | regex_cdn | 236 MB |
| 7 | sacrednaturepath.com/v4 | regex_cdn | 601 MB |
| 8 | sacrednaturepath.com/v3 | regex_cdn | 248 MB |
| 9 | sacrednaturepath.com/v2 | regex_cdn | 613 MB |
| 10 | mmemoryhealth2.com | regex_cdn | 220 MB |
| 11 | cocob1fr.online | regex_cdn | 319 MB |
| 12 | cdn.converteai.net (m3u8 #1) | regex_cdn | 718 MB |
| 13 | thegelatide.com | regex_cdn | 268 MB |
| 14 | cdn.converteai.net (m3u8 #2) | regex_cdn | 240 MB |

**Total: 5.76 GB | 13m 32s | ~7.3 MB/s throughput**

---

## Architecture Snapshot (Post-Stress-Test)

```
download.js (Entry Point — Pipeline Master)
│   extractIds(): regex → CDN validation → puppeteer fallback
│   processVsl(): extract → discover → download → merge → cleanup
│   runSequential() / runParallel(): ≤10 seq, >10 parallel (allSettled)
│
├── lib/extractor.js    — 4-strategy regex cascade + multi-strategy Puppeteer
│     extractViaRegex(): CDN URL > config id > URL path > generic hex
│     extractViaPuppeteer(): .ts intercept > JSON POST > player.js response body
│
├── lib/discoverer.js   — Binary search segment count via HEAD
├── lib/downloader.js   — Stream-to-disk segment download (settled guard)
├── lib/pool-manager.js — Semaphore/concurrency limiter (429 auto-tuning)
├── lib/keep-alive-agent.js — Singleton HTTPS agent (SSL reuse, maxSockets=20)
├── lib/config.js       — Static constants & limits
├── lib/ffmpeg.js       — Validation, concat list, merge (demuxer + fallback), cleanup
└── lib/progress.js     — Multi-bar CLI progress + MetricsTracker (TTY/non-TTY)
```

**Dependencies:** `puppeteer@^24.x`, `cli-progress@^3.12`, `ffmpeg` (external binary >=7.x)
**Runtime:** Node.js >= 18 LTS

---

## Extraction Strategy Reference

Documentação das estratégias de extração para referência futura em refatorações.

### Regex Cascade (`extractViaRegex`)

```
1. Fetch page HTML → find scripts.converteai.net/{accountId}/...player.js
2. Download player.js content
3. Strategy A (regex_cdn):     Match cdn.converteai.net/{uuid}/{hex24} in JS body
4. Strategy B (regex_config):  Match mediaId:"hex24" or video_id:"hex24"
5. Strategy C (regex_url_fallback): Extract hex24 from /players/{id}/ URL path
6. Strategy D (regex_generic): Match any "hex24" in JS body
```

### CDN Validation Gate (`extractIds`)

```
regex result → HEAD cdn.converteai.net/{account}/{mediaId}/video/720p/segment_0.ts
  → 200: accept regex result
  → 403: reject regex, fallback to Puppeteer
```

### Puppeteer Multi-Strategy (`extractViaPuppeteer`)

```
page.on('request'):
  Priority 1: .ts URL → extractIdsFromCdnUrl(url)
  Priority 2: POST vturb.net/x → parse JSON body (vi, ui fields)

page.on('response'):
  Priority 3: player.js response body → match cdn.converteai.net/{uuid}/{hex24}
```

### Known Edge Cases

| Pattern | Example | Strategy That Resolves | Notes |
|---|---|---|---|
| Player ID ≠ Media ID | triicksforhealth.com | regex_cdn | CDN URL in player.js body has correct ID |
| Dynamic player swap | sugarharmon7.online | puppeteer_playerjs_cdn | Custom script loads second player.js at runtime |
| Direct CDN URL input | cdn.converteai.net/...m3u8 | regex_cdn | accountId + mediaId extracted directly from URL |
| AB-test player path | cocob1fr.online | regex_cdn | URL path: /ab-test/{id}/ instead of /players/{id}/ |

---

## Preferences

**Model Guidance Shown:** 2026-04-01
