# Roadmap

**Current Milestone:** All milestones complete — MVP v1 ✅
**Status:** Complete

---

## M1 - Setup & Extração ✅

**Goal:** Configurar o scaffolding CLI tool e implementar os 3 métodos de cascata (Regex + Puppeteer).
**Target:** Garantir que accountId e mediaId sejam capturados de qualquer VSL com limite de tempo.
**Completed:** 2026-04-01

### Features

**[CLI Entry Point]** - DONE
- Recepção de N argumentos URLs (node download.js url1 url2)
- Pipeline orchestrator skeleton (Sem visual final)

**[Extractor]** - DONE
- Método 1: Regex rápida e limpa em página e `player.js`
- Método 2: Puppeteer captura de JSON `POST /x`
- Método 3: Puppeteer interceptação do `.ts` request

---

## M2 - Discoverer, Pool Global e Downloader ✅

**Goal:** Sistema multitarefa eficiente com respeito a limites da CDN Vturb.
**Completed:** 2026-04-01 | **Code Review:** APPROVED (0 criticals, 1 major non-blocking)

### Features

**[Pool & Config]** - DONE
- Semaphore / Pool Global (Max 16 conexões globais e ~5 workers por VSL)
- Ajuste e auto-tuning empírico do limite dinâmico de conexões 

**[Discoverer]** - DONE
- Realizar HTTP HEAD responses via Busca Binária até estressar os status codes `200` vs `403/404`

**[Downloader]** - DONE
- Criar a rotina de baixar chunks (`segment_N.ts`) e salva-los no disco (stream-to-disk pipeline com native `https` nodejs).
- Implementação de resume/retry and HTTP keep-alive.

---

## M3 - Concatenação & CLI Completa ✅

**Goal:** Mesclar os arquivos gerados, exibir progresso visual e finalizar o MVP de maneira agradável.
**Completed:** 2026-04-01 | **Code Review:** Pending

### Features

**[Merger]** - DONE
- Validação fail-fast do ffmpeg no PATH com versão reportada.
- Geração de concat list ordenada por index numérico.
- Merge via ffmpeg concat demuxer com fallback pipe-concat.
- Cleanup automático de segmentos `.ts` após merge bem-sucedido.

**[CLI Output Visuals]** - DONE
- Multi-bar progress com `cli-progress` (barras individuais por VSL + barra global).
- Cálculo em tempo real de Speed (MB/s), ETA e Total Size via `MetricsTracker`.
- Degradação graceful para non-TTY (pipe, CI).
- Resumo final com ícones técnicos Unicode, sem emojis.
- Exit code semântico (0 = sucesso, 1 = falha parcial/total).

**[Tech Debt Fix]** - DONE
- Guard `settled` no Promise constructor de `downloadSegment` (F-06 M2).

---

## Future Considerations

- Custom configuration (`--workers`, `--output`)
- GUI/Web Interface Desktop Application
- Auto-Detecção de Criptografia DRM/AES-128 e desencriptação em ram
- Suporte para múltiplas resoluções na fase de extrator (360p, 480p, 720p, 1080p)
