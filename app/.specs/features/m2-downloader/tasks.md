# Tasks: M2 Downloader

A granularidade desta fase foi drasticamente aumentada para garantir completude em código de bloco único e testes em isolamento (SOLID), minimizando as mutações em massa vistas no cenário da M1 e evitando problemas de performance nativa do Nodejs.

- `[ ]` Tarefas pendentes
- `[/]` Tarefas em progresso
- `[x]` Tarefas finalizadas

## Fase 1: Infraestrutura de Controle de Processamento (Pool Manager)

O controle do Node Event-Loop deve ser estrito. Nunca subimos um download que o Pooling não autorize antes.

- [x] **TSK-1.1: Estrutura Base do PoolManager Limitado** [REQ: POOL-01]
  - Instanciar classe `TaskPoolManager` mantendo `activeCount` local.
  - Implementar método isolado `enqueue(task)` empurrando workers para um loop-state array nativo.
  - *Verificação:* O script não pode iniciar rotinas paralelamente acima do `maxLimit` estabelecido via construtor.

- [x] **TSK-1.2: Motor de Escalabilidade Limitada** [REQ: POOL-01]
  - Implementar engine de reentrada `__processQueue()`.
  - Usar blocos de resguardo estritos: `try/finally` para decrementar sempre o contador de slots abertos mesmo em exceções brutais, para não criar slots permanentemente fechados e estagnar (deadlocks gotejantes).

- [x] **TSK-1.3: Estratégia de Auto-Tuning contra CDN (Rate Limiting)** [REQ: POOL-01]
  - Construir escuta ativa no `catch` interno das Promises da Pipeline para `Status 429`. 
  - Engatilhar rotina de contenção: A classe abaixa ativamente seu `maxLimit` interno e barra o next-cycle (`Math.max(1, limit / 2)`).
  - *Verificação:* O pool reage defensivamente perante um erro da origin server que retorne 429.

## Fase 2: Módulo Discoverer de Volumes (Busca Rápida)

Para não requisitarmos manifestos HLS encriptados complexos, faremos engenharia reversa no Endpoint REST dos arquivos.

- [x] **TSK-2.1: Agente HTTPS Limpo (HEAD Method)** [REQ: DISC-01]
  - O método nativo deve unicamente enviar requests curtas `http.request({ method: 'HEAD' })` desativando redirects nativos e mantendo Timeouts rígidos (<3s).
  - *Verificação:* Validar se responde 200 para .ts válido ou 403 para .ts nulo.

- [x] **TSK-2.2: Algoritmo de Teto O(log n)** [REQ: DISC-01]
  - Em vez de buscar sequencialmente (1, 2, 3..), a função pula os file limits em expoentes constantes (ex: teste 50, dps 100, dps 150) até receber status > 400. Definindo o `UpperBound` em poucas reqs.

- [x] **TSK-2.3: Estreitamento Final (Binary Narrowing Down)** [REQ: DISC-01]
  - Após achar em que teto ele corta, aplicar a formula binária (`Math.floor((min + max) / 2)`) para exaurir precisamente qual o índice do último `segment_N.ts` que retorna 200. Retorna a contagem exata pra Factory.

## Fase 3: Stream Pipeline e Downloader de Chunks Naturais

Precisamos poupar Garbage Collector da Máquina Host evitando `res.on('data', chunk => buffer+=chunk)`.

- [x] **TSK-3.1: Instanciação Custom Keep-Alive** [REQ: PIPL-01]
  - Construir o utilitário Singleton usando `new https.Agent({ keepAlive: true, maxSockets: 20 })`. Reutilizar os handshakes SSL com o host vturb economiza muita latência e CPU.

- [x] **TSK-3.2: WriteStreams Cirúrgicos (Memória O(1))** [REQ: PIPL-01]
  - Unir o módulo `https.get(url, req)` aos Eventos nativos via `stream.pipeline` linkados na File System `fs.createWriteStream()`.

- [x] **TSK-3.3: Prevenção de Files Zumbis e Eventuais Silêncios** [REQ: PIPL-01]
  - Envolver os downloads com controle custom de `Timeout()`, se for destruído engatilhar Error handling explícito abortando o evento Stream. Em caso de Reject ou timeout, disparar exclusão local manual (`fs.unlink`) do blob inconcluso criado.

## Fase 4: Orquestração e Entry Point Híbrido

- [x] **TSK-4.1: CLI Loop Strategy de Volumetria** [REQ: POOL-01]
  - Substituir `map(async)` primitivo no `download.js`.
  - Check Condicional: se a CLI passar < 10 VSLs, rodar `for..of` sincrono orquestrando VSL a VSL com 100% de dedicação do pool para completude linear. Se > 10, usar balanceamento Promise pareado.

- [x] **TSK-4.2: Encadeamento Final (Pipeline Master)**
  - Organizar lógica vital: 
    1) Recebe IDs do Extractor 
    2) Entrega mediaId para Discoverer, extrai total N. 
    3) Cria Array longo `segment_0.ts` até `segment_N.ts`.
    4) Monta Array com `pool.enqueue(() => downloadStream())`.
    5) Aguarda resolução final unificada.
