# Vturb VSL Batch Downloader

**Vision:** Uma ferramenta CLI nativa de altíssima performance (stream-to-disk) que extrai, descobre, e realiza downloads massivo e paralelo de arquivos HLS (VSLs do Vturb) evitando taxa de ratelimit CDN e restrições.
**For:** João (Desenvolvedor) - necessidades de backup automotizadas para análises e engenharias reversas.
**Solves:** A impossibilidade de salvar diretamente VSLs por conta do bloqueio nativo aos players e a extração insalubre linha por linha sendo feita humanamente.

## Goals

- **Performance Extrema:** 1 VSL completada em menos de 40s ou em média >7 MB/s na extração+concatenação.
- **Batch Processing Resiliente:** Processamento multithread 3 VSLs simultaneamente usando max 16 conexões globais sem esbarrar no Limite HTTP/429 da Cloudflare CDN.

## Tech Stack

**Core:**
- Framework: `Node.js >= 18 LTS`
- Language: `JavaScript` (Vanilla, no TypeScript allowed at phase MVP)
- Build/Package: Nativo via terminal Node.js

**Key dependencies:**
- **nativo:** `https`, `stream/promises`
- **puppeteer** (`^22.x`): Para lidar e interceptar redes das páginas quando o extrator falhar na regex.
- **ffmpeg** (external `> 7.x`): Processamento final da concatenação do output da pasta paralela.

## Scope

**v1 includes:**
- Multiplos videos por comandos strings no CLI (ex: `node download.js url1 url2`).
- 3 níveis de fallback adaptáveis na detecção dos IDs `accountId` + `media_id`.
- Busca Binária paralela para descoberta do volume total de fragmentos HLS.
- Processo de downloads paralelos fragmentados (`chunk by chunk`).
- `Connection Pool Semaphore` robusto para limite real de processamento TCP.

**Explicitly out of scope:**
- Seleções ou dropdowns de resoluções de vídeos fixas.
- Baixar conteúdos sob encriptação DRM ou AES.
- Interface Gráfica interativa de navegador (GUI Web App).

## Constraints
- Pipeline deve operar com streams sob Node (`NodeJS limit < 30 MB process buffer overhead`), proibido armazenar todo o conteúdo binário da RAM antes do `ffmpeg`.
- Puppeteer deve focar em Headless, rápido timeout.
