# TDD — Vturb VSL Batch Downloader

| Campo             | Valor                                 |
| ----------------- | ------------------------------------- |
| Tech Lead         | @João                                 |
| Time              | João (solo)                           |
| Epic/Ticket       | N/A                                   |
| Status            | Draft                                 |
| Criado em         | 2026-04-01                            |
| Última Atualização| 2026-04-01                            |

---

## Contexto

A plataforma **Vturb (ConverteAI)** é um serviço de hospedagem de vídeos focado em conversão, amplamente usado no mercado brasileiro de infoprodutos para hospedar **VSLs (Video Sales Letters)**. Os vídeos são entregues via **HLS (HTTP Live Streaming)** — o vídeo completo é dividido em centenas de segmentos `.ts` de ~400KB cada, servidos progressivamente por uma CDN (AWS CloudFront + S3).

**Background técnico**: O player Vturb utiliza a **MediaSource API** do browser para intermediar o streaming. Um Web Component (`<vturb-smartplayer>`) carrega um script de configuração (`player.js`) que contém os IDs do vídeo e, em seguida, carrega um SDK (`smartplayer-wc`) que gerencia a busca e reprodução dos segmentos via HLS.

**Domínio**: Ferramentas de scraping e download de conteúdo de vídeo para uso pessoal e análise de concorrência no mercado de marketing digital.

**Stakeholders**: João (desenvolvedor e usuário) — necessidade pessoal de baixar VSLs para estudo e referência.

---

## Definição do Problema e Motivação

### Problemas que Estamos Resolvendo

- **Impossibilidade de download direto**: VSLs hospedadas no Vturb não oferecem botão de download. O vídeo é fracionado em centenas de segmentos `.ts` entregues sob demanda via HLS, tornando impossível um simples "Salvar Como".
  - **Impacto**: Perda de tempo manual tentando capturar o vídeo por ferramentas genéricas que não entendem o padrão Vturb.

- **Extração manual de URLs é trabalhosa**: Para cada VSL, é necessário abrir DevTools, navegar na aba Network, identificar o padrão de URL dos segmentos, descobrir o total de segmentos, baixar um a um e mesclar com ffmpeg.
  - **Impacto**: Processo que leva 15-30 minutos por vídeo quando feito manualmente.

- **Download de múltiplas VSLs é inviável manualmente**: Quando há necessidade de baixar 5, 10 ou 50 VSLs para análise, o processo manual se torna proibitivo.
  - **Impacto**: Horas de trabalho repetitivo e propenso a erros.

- **Ausência de ferramenta CLI amigável**: Não existe uma ferramenta de linha de comando que abstraia toda a complexidade (extração de IDs, descoberta de segmentos, download paralelo, mesclagem) em um único comando simples e com feedback visual claro.
  - **Impacto**: Barreira técnica alta para uso frequente.

### Por que Agora?

- Necessidade imediata de baixar VSLs para análise de concorrentes e estudo de estratégias de vendas.
- A estrutura da CDN ConverteAI foi mapeada e os padrões são estáveis (sem tokens dinâmicos nos segmentos, CORS aberto).
- Benchmarks já realizados comprovam viabilidade técnica (211 MB em 27 segundos).

### Impacto de NÃO Resolver

- **Produtividade**: Continuar gastando 15-30 min por VSL em processo manual.
- **Escalabilidade**: Impossível fazer análise em batch de múltiplas VSLs de concorrentes.

---

## Escopo

### ✅ No Escopo (MVP)

- Download de VSLs Vturb/ConverteAI via CLI
- Input via argumentos de linha de comando: `node download.js url1 url2 ... urlN`
- Extração automática de `accountId` e `media_id` (regex no `player.js` + fallback Puppeteer)
- Descoberta automática do total de segmentos (busca binária via HEAD requests)
- Download paralelo com pool de conexões controlado (múltiplas VSLs + múltiplos segmentos)
- Mesclagem automática de segmentos via ffmpeg (`-c copy`, sem re-encoding)
- Resolução fixa 720p
- Naming automático: `video_1.mp4`, `video_2.mp4`...
- Interface CLI agradável com:
  - Barra de progresso por VSL
  - Velocidade de download em tempo real
  - ETA estimado
  - Sumário final (total baixado, tempo, erros)
- Skip de segmentos já baixados (resume/retry)

### ❌ Fora do Escopo (MVP)

- Seleção de resolução (360p/480p/1080p) — V2
- Suporte a vídeos com DRM/AES-128 criptografados — V2
- Interface gráfica (GUI/Web) — V2
- Suporte a outras plataformas de vídeo (não-Vturb) — V2
- Renomear arquivos pelo título/URL da página — V2
- Arquivo de configuração (`config.json`) — V2

### 🔮 Considerações Futuras (V2+)

- Suporte a múltiplas resoluções com seleção automática (melhor disponível)
- Descriptografia AES-128 para vídeos protegidos por DRM
- Input via arquivo `urls.txt` ou pipe stdin
- Arquivo de configuração para headers e concorrência customizados
- Naming inteligente baseado no domínio/path da página

---

## Solução Técnica

### Visão Geral da Arquitetura

O sistema é um CLI tool Node.js que opera em 4 fases sequenciais com overlap (pipeline). Cada VSL passa pelas fases independentemente, permitindo que enquanto uma VSL está sendo baixada, outra já está sendo extraída.

**Componentes Principais**:

- **Entry Point (CLI)**: Parseia argumentos, orquestra o pipeline, exibe progresso
- **Extractor**: Extrai `accountId` e `media_id` de qualquer URL de página Vturb
- **Discoverer**: Encontra o último segmento via busca binária
- **Downloader**: Pool de workers paralelos com stream-to-disk
- **Merger**: Concatena segmentos via ffmpeg
- **Pool**: Semaphore para controle de concorrência global

**Diagrama de Arquitetura**:

```mermaid
graph TD
    CLI["CLI Entry Point"] --> EXT["Extractor"]
    EXT -->|accountId + mediaId| DISC["Discoverer"]
    DISC -->|lastSegment| DL["Downloader"]
    DL -->|segments/*.ts| MRG["Merger"]
    MRG -->|video_N.mp4| OUT["Output"]

    EXT -->|Método 1| REGEX["Regex no player.js"]
    EXT -->|Método 2 fallback| PUPP["Puppeteer POST /x"]
    EXT -->|Método 3 fallback| PUPP2["Puppeteer intercept .ts"]

    DL --> POOL["Global Connection Pool"]
    POOL -->|16 max| CDN["CDN CloudFront"]
```

### Fluxo de Dados

```mermaid
sequenceDiagram
    participant U as Usuário
    participant CLI as CLI
    participant EXT as Extractor
    participant CDN as CDN ConverteAI
    participant DISC as Discoverer
    participant DL as Downloader
    participant FFM as ffmpeg

    U->>CLI: node download.js url1 url2
    
    loop Para cada URL
        CLI->>EXT: extrair(url)
        EXT->>CDN: GET página HTML
        CDN-->>EXT: HTML com script URL
        EXT->>CDN: GET player.js
        CDN-->>EXT: JS com video.id
        EXT-->>CLI: accountId, mediaId
        
        CLI->>DISC: discover(accountId, mediaId)
        DISC->>CDN: HEAD segment_N - busca binária
        CDN-->>DISC: 200/404
        DISC-->>CLI: lastSegment 604
        
        CLI->>DL: download 0..604
        loop 5 workers paralelos
            DL->>CDN: GET segment_N.ts stream
            CDN-->>DL: bytes para disco
        end
        DL-->>CLI: downloadedBytes
        
        CLI->>FFM: concat para video_N.mp4
        FFM-->>CLI: arquivo final
    end
    
    CLI-->>U: Sumário final
```

### Padrão de URL da CDN

A URL dos segmentos segue um padrão **determinístico** e **estável**:

```
https://cdn.converteai.net/{accountId}/{media_id}/video/{resolução}/segment_{N}.ts
```

| Componente | Origem | Exemplo |
|---|---|---|
| `cdn` | Campo `config.cdn` no `player.js` | `cdn.converteai.net` |
| `accountId` | URL do script no HTML da página | `ae4c1cdc-6145-4810-8c75-78e378a99824` |
| `media_id` | Campo `video.id` no `player.js` | `698a8714d36ca2951c49ae9e` |
| Resolução | Fixo no MVP | `720p` |
| N | 0 até lastSegment | `0` ... `604` |

### Sistema de Extração - 3 Métodos em Cascata

```mermaid
flowchart TD
    URL["URL da Página"] --> M1{"Método 1: Regex"}
    M1 -->|GET HTML| R1["Extrair accountId + playerId"]
    R1 -->|GET player.js| R2["Extrair media_id do campo video.id"]
    R2 -->|Sucesso ~500ms| OK["IDs Extraídos"]
    
    M1 -->|Falhou| M2{"Método 2: Puppeteer POST /x"}
    M2 -->|Interceptar payload JSON| P1["accountId + media_id"]
    P1 -->|Sucesso ~3s| OK
    
    M2 -->|Falhou| M3{"Método 3: Puppeteer .ts"}
    M3 -->|Interceptar primeira request .ts| T1["Parse URL do segmento"]
    T1 -->|Sucesso ~10s| OK
    
    M3 -->|Falhou| ERR["Erro: URL não suportada"]
```

**Método 1 — Regex no player.js** (primário):
- Regex no HTML: `scripts\.converteai\.net/([a-f0-9-]{36})/players/([a-f0-9]{24})/`
- Regex no JS: `video:\{[^}]*id:"([a-f0-9]{24})"`
- Custo: 2 HTTP GETs, ~500ms, zero CPU

**Método 2 — Puppeteer intercepta POST /x** (fallback 1):
- `page.on('request')` captura POST para `a.vturb.net/x`
- Payload JSON contém `accountId` e `metadata.media_id`
- Custo: ~3s, instância Puppeteer

**Método 3 — Puppeteer intercepta .ts** (fallback 2):
- Captura a URL da primeira request a `segment_*.ts`
- Regex na URL para extrair os IDs
- Custo: ~10s, precisa esperar o vídeo carregar

### Modelo de Concorrência

```
┌─────────────────────────────────────────────┐
│         GLOBAL CONNECTION SEMAPHORE         │
│              (16 slots máx)                 │
├─────────────┬─────────────┬─────────────────┤
│  VSL Pool   │  VSL Pool   │   VSL Pool      │
│  (5 workers)│  (5 workers)│   (5 workers)   │
│  VSL #1     │  VSL #2     │   VSL #3        │
└─────────────┴─────────────┴─────────────────┘
         ↓ VSLs #4, #5, ... aguardam slot
```

| Parâmetro | Valor | Justificativa |
|---|---|---|
| Global connections | 16 | Satura banda residencial 50-100 Mbps sem throttle |
| VSLs paralelas | 3 | 3 x 5 = 15 menor ou igual a 16; acima disso não há ganho de banda |
| Workers por VSL | 5 | Sweet spot testado empiricamente |
| HTTP Keep-Alive | Sim | Reutiliza TCP/TLS, economiza ~200ms/handshake |
| Auto-tuning | Sim | Mede throughput a cada 5s, ajusta concorrência |

**Auto-tuning**:
- Se throughput/conexão menor que 200 KB/s por 10s: reduz VSLs paralelas (mín: 1)
- Se throughput/conexão maior que 1 MB/s e há slots sobrando: aumenta VSLs paralelas (máx: 4)
- Filosofia: reduz rápido, aumenta devagar

### Interface CLI

```
╔═══════════════════════════════════════════════════════╗
║        🎬 Vturb Batch VSL Downloader                 ║
╠═══════════════════════════════════════════════════════╣
║  VSLs: 5 | Resolution: 720p | Workers: 3×5           ║
╚═══════════════════════════════════════════════════════╝

📋 Fila de processamento:
  1. https://site1.com/vsl1
  2. https://site2.com/vsl2
  3. https://site3.com/vsl3

🔍 Extraindo IDs...
  ✅ VSL-1: media_id=698a... (604 segmentos)
  ✅ VSL-2: media_id=71ab... (320 segmentos)

📥 Baixando (3 VSLs paralelas, 16 conexões):

  VSL-1 [████████████████████░░░░] 83%  156/188 MB  6.2 MB/s
  VSL-2 [██████████░░░░░░░░░░░░░░] 42%   68/162 MB  4.1 MB/s
  VSL-3 [████░░░░░░░░░░░░░░░░░░░░] 18%   41/228 MB  3.8 MB/s
  VSL-4  ⏳ aguardando slot...

  Global: 265/780 MB | 14.1 MB/s | ETA 0m 36s

🔗 Mesclando:
  ✅ video_1.mp4 (188 MB)
  ✅ video_2.mp4 (162 MB)

🎉 Concluído em 1m 12s — 5 vídeos, 780 MB total
```

### Estrutura de Arquivos

```
vturb-vsl-scrapper/
├── download.js          → Entry point CLI, orquestra pipeline
├── lib/
│   ├── config.js        → Constantes, headers, limites
│   ├── extractor.js     → 3 métodos de extração em cascata
│   ├── discoverer.js    → Busca binária do último segmento
│   ├── downloader.js    → Pool de downloads paralelos + stream
│   ├── merger.js        → ffmpeg concat
│   └── pool.js          → Semaphore para concorrência
├── package.json
└── .specs/
    ├── PROMPT.md        → Dados de referência (headers, URLs)
    └── TDD.md           → Este documento
```

---

## Riscos

| Risco | Impacto | Probabilidade | Mitigação |
|---|---|---|---|
| **CDN retorna 429 (rate limit via WAF)** | Alto — download para | Baixa (não observado com 8 conexões) | Backoff exponencial automático; reduzir concorrência; respeitar limite de 16 conexões |
| **ConverteAI muda formato do player.js** | Médio — extração regex quebra | Média (plataforma evolui) | 3 métodos em cascata; Puppeteer como fallback robusto |
| **Vídeo com DRM/AES-128** | Alto — segmentos criptografados | Baixa (vídeo testado tinha drm: false) | Detectar flag drm no player.js; informar usuário; implementar descriptografia em V2 |
| **Segmento corrompido durante download** | Baixo — 1 segmento com defeito | Baixa | Validação do sync byte MPEG-TS (0x47); retry automático; limpeza de arquivo parcial |
| **Banda saturada com muitas VSLs** | Médio — lentidão sem ganho | Alta (depende da conexão) | Auto-tuning baseado em throughput medido a cada 5s |
| **Puppeteer falha ao carregar página** | Médio — extração do fallback falha | Baixa | Timeout de 30s; puppeteer-extra-plugin-stealth se necessário |

---

## Plano de Implementação

| Fase | Tarefa | Descrição | Estimativa |
|---|---|---|---|
| **Fase 1 — Setup** | Estrutura do projeto | Criar pasta lib/, config, package.json com puppeteer | 0.5h |
| | Pool/Semaphore | Implementar pool.js com acquire/release baseado em Promises | 0.5h |
| **Fase 2 — Extração** | Extractor (regex) | Método 1: GET HTML + GET player.js + regex | 1h |
| | Extractor (Puppeteer) | Métodos 2 e 3: interceptar POST /x e .ts | 1.5h |
| **Fase 3 — Core** | Discoverer | Busca binária com expansão exponencial | 0.5h |
| | Downloader | Workers paralelos com stream-to-disk, Keep-Alive, validação | 1.5h |
| | Merger | ffmpeg concat com filelist.txt + fallback binário | 0.5h |
| **Fase 4 — CLI** | Entry point | Parsear args, orquestrar pipeline, output formatado | 1h |
| | Progresso visual | Barras de progresso, velocidade, ETA, sumário | 1h |
| **Fase 5 — Testes** | Teste funcional | Download da VSL conhecida, comparar tamanho + ffprobe | 0.5h |
| | Teste batch | Download de 3+ VSLs em paralelo, validar integridade | 0.5h |

**Estimativa Total**: ~9 horas (~1-2 dias)

**Dependências entre fases**: Fase 1 → Fase 2 → Fase 3 → Fase 4 → Fase 5

---

## Estratégia de Testes

| Tipo de Teste | Escopo | Abordagem |
|---|---|---|
| **Funcional (1 VSL)** | Download completo de VSL conhecida | Comparar tamanho do arquivo (~188 MB) e validar com ffprobe |
| **Funcional (Batch)** | Download de 3+ VSLs em paralelo | Verificar que todos os .mp4 são gerados e reproduzíveis |
| **Extração** | Validar os 3 métodos de extração | Comparar IDs extraídos com os conhecidos do PROMPT.md |
| **Resiliência** | URL inválida, página sem Vturb, 404 | Verificar que erros são tratados e reportados sem crash |
| **Performance** | Tempo e throughput | Comparar com baseline (27s / 7.76 MB/s para 1 VSL) |

### Cenários de Teste

**Extração**:
- ✅ URL com player Vturb → extrai accountId + mediaId via regex
- ✅ URL sem player Vturb → fallback Puppeteer → erro gracioso
- ✅ IDs extraídos correspondem aos observados no Network tab

**Download**:
- ✅ 1 VSL → download completo, arquivo ~188 MB, reproduzível
- ✅ 3 VSLs → todos gerados, sem corrupção, progresso exibido
- ✅ Segmento já existente → skip (resume)
- ✅ Segmento retorna 403/404 → retry com backoff

**Merge**:
- ✅ ffmpeg instalado → gera .mp4
- ✅ ffmpeg ausente → fallback .ts concatenado + instrução ao usuário

---

## Métricas de Sucesso

Baseado nos benchmarks empíricos realizados durante a fase de pesquisa:

| Métrica | Baseline (v1 sequencial) | Target (v2 otimizado) | Medição |
|---|---|---|---|
| Tempo para 1 VSL (605 seg, ~211 MB) | 3m 7s | menor que 30s | Cronômetro no CLI |
| Throughput (1 VSL) | 1.17 MB/s | maior que 7 MB/s | Cálculo bytes/tempo |
| Tempo para 3 VSLs (~630 MB) | ~9m 21s (estimado sequencial) | menor que 1m 30s | Cronômetro no CLI |
| Uso de CPU durante download | N/A | menor que 10% | Task Manager |
| Uso de RAM (pico) | ~50 MB (buffer em RAM) | menor que 30 MB (stream) | Process monitor |
| Taxa de sucesso (segmentos) | 100% (0 erros em 605) | maior que 99.5% | Contagem erros/total |
| Tempo de extração de IDs | N/A (manual) | menor que 1s (regex) | Log do extractor |

**Critérios de Aceite**:
- O download de 1 VSL completa em menos de 40 segundos
- O arquivo .mp4 resultante é reproduzível sem artefatos
- O CLI exibe progresso em tempo real sem travamentos
- Erros são reportados sem crash do processo

---

## Alternativas Consideradas

| Opção | Prós | Contras | Por que não? |
|---|---|---|---|
| **Node.js nativo (Escolhido)** | Módulo https nativo sem deps; Event loop async perfeito para I/O-bound; stream.pipeline para zero-buffer; HTTP Agent com Keep-Alive nativo; Já testado: 7.76 MB/s | Sem tipagem forte | ✅ **Escolhido** — melhor performance testada, menor overhead |
| Python + requests | Sintaxe simples; Ecossistema rico | GIL limita paralelismo real; asyncio mais complexo; Sem stream-to-disk tão simples | GIL penaliza I/O concorrente; Node.js é nativamente async |
| yt-dlp | Suporte a centenas de plataformas; Comunidade ativa | Não suporta Vturb; Sem controle fino de concorrência; Dependência pesada | Vturb não suportado; sem controle sobre extração |
| Python + ffmpeg streaming | ffmpeg faz tudo | Precisa do m3u8 completo; Sem controle de headers customizados | CDN exige headers específicos que ffmpeg não injeta facilmente |
| Browser extension | Acesso direto ao Network tab | Não automatizável; Sem batch download; Manual | Não resolve automação e batch |

**Critérios de Decisão**:
1. Performance de I/O concorrente (peso: 40%) → Node.js vence
2. Simplicidade de streaming para disco (peso: 25%) → stream.pipeline nativo
3. Benchmarks reais comprovados (peso: 20%) → 7.76 MB/s testado
4. Ecossistema para headless browser (peso: 15%) → Puppeteer é Node.js-first

---

## Dependências

| Dependência | Tipo | Versão | Necessidade | Risco |
|---|---|---|---|---|
| **Node.js** | Runtime | 18+ LTS | Obrigatório | Baixo — já instalado |
| **ffmpeg** | Binário externo | 7.x+ | Obrigatório (merge) | Baixo — já instalado (7.1) |
| **puppeteer** | npm package | ^22.x | Fallback extração | Baixo — download de Chromium (~200 MB) |
| **Módulo https (nativo)** | Node.js core | N/A | HTTP requests | Nenhum — built-in |
| **Módulo stream/promises (nativo)** | Node.js core | N/A | Pipeline stream | Nenhum — built-in Node 15+ |
| **CDN ConverteAI (CloudFront)** | Serviço externo | N/A | Fonte dos segmentos | Baixo — alta disponibilidade 99.99% |

> **Nota**: O package `node-fetch` foi **removido** em favor do módulo nativo `https`, eliminando uma dependência externa e reduzindo overhead.

---

## Requisitos de Performance

Derivados dos benchmarks empíricos realizados em 2026-04-01:

| Métrica | Requisito | Benchmark Real | Método de Medição |
|---|---|---|---|
| Throughput (1 VSL, 8 workers) | 6+ MB/s | 7.76 MB/s | bytes baixados / tempo |
| Latência por segmento (~400 KB) | menor que 500ms | ~35ms (em paralelo) | tempo individual do fetch |
| Tempo total (605 seg, 211 MB) | menor que 40s | 27s | cronômetro do CLI |
| Conexões simultâneas (1 VSL) | 5-8 | 8 | maxSockets do Agent |
| Conexões simultâneas (3 VSLs) | 12-18 | 15 (3x5) | pool global |
| Uso de RAM (stream-to-disk) | menor que 30 MB | ~3 MB (buffers) | process.memoryUsage() |
| Uso de CPU | menor que 10% | menor que 5% | observação Task Manager |
| Tempo de extração (regex) | menor que 2s | ~500ms | log do extractor |
| Tempo de merge (ffmpeg) | menor que 10s | ~5s | log do merger |

**Limites da CDN observados**:
- access-control-allow-origin: * (CORS irrestrito)
- Zero respostas 429 com 8 conexões paralelas
- Sem tokens dinâmicos nos segmentos .ts
- Keep-Alive suportado (reuso de conexão confirmado)

---

## Glossário

| Termo | Descrição |
|---|---|
| **VSL** | Video Sales Letter — vídeo de vendas usado em marketing digital |
| **HLS** | HTTP Live Streaming — protocolo que divide vídeo em segmentos .ts servidos via HTTP |
| **Segmento .ts** | Transport Stream — arquivo binário contendo um trecho do vídeo (~2-10s, ~400 KB) |
| **m3u8** | Formato de playlist HLS que lista os segmentos e suas URLs |
| **Vturb** | Plataforma de hospedagem de vídeos (anteriormente ConverteAI) focada em conversão |
| **accountId** | UUID que identifica a conta do criador no Vturb |
| **media_id** | Hash de 24 chars que identifica o vídeo específico na CDN |
| **player_id** | Hash de 24 chars que identifica a configuração do player (diferente do media_id) |
| **Sync byte** | Byte 0x47 que marca o início de um pacote MPEG-TS válido |
| **Keep-Alive** | Reutilização de conexão TCP/TLS para múltiplas requests HTTP |
| **Semaphore** | Primitiva de sincronização que limita o acesso concorrente a um recurso |
| **Stream-to-disk** | Técnica de gravar dados diretamente no disco conforme chegam, sem buffer completo em RAM |
| **Auto-tuning** | Ajuste dinâmico de parâmetros baseado em métricas observadas em tempo real |
