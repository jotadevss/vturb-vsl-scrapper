# State

**Last Updated:** 2026-04-01T23:08:00Z
**Current Work:** M3 - Concatenação & CLI Completa — ✅ COMPLETE (T0-T10 all done)

---

## Recent Decisions (Last 60 days)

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
Nenhum listado

---

## Lessons Learned

### L-001: Streams Network + File System exigem Cleanup Guards (2026-04-01)
**Context:** M2 Code Review identificou que `cleanupAndReject` no downloader pode ser chamado duas vezes em race conditions (error + pipeline failure simultâneos).
**Problem:** Double-call ao reject via `fs.unlink` duplicado sem guard.
**Solution:** Adicionar flag `settled` no Promise constructor. Corrigir no início da M3.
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

---

## Todos
- [ ] Criar .specs/features/m3-merger-cli/spec.md (Specify Phase)
- [ ] Discutir gray areas do M3 com o usuário
- [x] Resolver débito técnico F-06 (cleanup guard no downloader) antes de implementar M3
