# Extractor & CLI Tasks

**Design**: `.specs/features/extractor/spec.md`
**Status**: Draft

---

## Execution Plan

### Phase 1: Foundation (Sequential)
```
T1 → T2
```

### Phase 2: Core Fallbacks (Sequential due to Cascade)
A lógica impõe que um interceptador assume se o outro falhar.
```
T2 ──→ T3 ──→ T4
```

### Phase 3: Integration (Sequential)
```
T4 ──→ T5
```

---

## Task Breakdown

### T1: Skeleton CLI Parsing

**What**: Parseamento dos inputs nativos da linha de comando e criação do loop mestre em memória.
**Where**: `app/download.js`
**Depends on**: None
**Reuses**: None
**Requirement**: EXT-01

**Tools**:
- MCP: `filesystem`
- Skill: NONE

**Done when**:
- [x] Se zero links, exibe `Uso: node download.js <url...>` e process.exit(1).
- [x] Aloca as promessas paralelamente/iterativamente.
- [x] Consegue imprimir no terminal "A URL X vai ser tratada".

**Verify**:
```bash
node download.js https://url.com
```
Deve processar uma array com indexação das URLs.

---

### T2: Vanilla Regex Scraper

**What**: Função nativa que efetua chamadas HTTP baseadas em manipulação de string para ler arquivos HTML e extrair as hashes UUID e ObjectID.
**Where**: `app/lib/extractor.js`
**Depends on**: None
**Reuses**: Node.js `https` module.
**Requirement**: EXT-02

**Tools**:
- MCP: `filesystem`
- Skill: NONE

**Done when**:
- [x] Realiza o GET limpo do site e mapeia a substring `scripts.converteai.net`.
- [x] Possui Error Handling caso o formato do `player.js` se ausente.
- [x] Exporta módulo utilitário final em Promessa.

**Verify**:
Testar mockando uma URL local com uma string fixa HTML vinda em RAM simulando as respostas estáticas.

---

### T3: Puppeteer JSON X Interceptor

**What**: Criação de navegador silencioso, com block em scripts supérfluos, e detecção de telemetria `a.vturb.net/x` contendo metadados de mídia.
**Where**: `app/lib/extractor.js`
**Depends on**: T2 (Ele é fallback, depende da assinatura da arquitetura da extração)
**Reuses**: `puppeteer`
**Requirement**: EXT-03

**Tools**:
- MCP: `filesystem`
- Skill: NONE

**Done when**:
- [x] Browser inicializa configurado com Args headless.
- [x] Page escuta RequestType === POST.
- [x] URL match `vturb.net/x` => Lê JSON Body.

**Verify**:
Acionar manualmente o puppeteer com uma head tag vazia; observar o timeout seguro ser validado.

---

### T4: Puppeteer Blob TS Interceptor

**What**: Interceptação tardia aguardando conexões baseadas na terminação de fragmentos do m3u8 playlist (`*.ts`).
**Where**: `app/lib/extractor.js` (Na mesma cascata)
**Depends on**: T3
**Reuses**: `puppeteer` interceptors.
**Requirement**: EXT-04

**Tools**:
- MCP: `filesystem`
- Skill: NONE

**Done when**:
- [x] Expressão regular divide de trás pra frente a string baseada da URL de uma request interceptada de chunk `.ts`.
- [x] Cleanup apropriado: O Browser fecha automaticamente (dispose process) imediatamente após extrair.

**Verify**:
A function aborta o Headless em segurança retornando o dictionary (`{ accountId, mediaId }`).

---

### T5: Integração do Master Pipeline

**What**: Conectar o extrator dentro do console central do `download.js` e mockar o repasse dos IDs adiante.
**Where**: `app/download.js`
**Depends on**: T1, T4
**Reuses**: None
**Requirement**: EXT-01, EXT-02, EXT-03, EXT-04

**Done when**:
- [x] App loop importa chamadas `require('./lib/extractor')`.
- [x] As URLs são extraídas com prints reais dos media_ids.
- [x] Console acusa explicitamente qual VSL gerou exceptions.

---

## Parallel Execution Map

```
Phase 1 & 2 (Cascatas de M1):
  T1 ──→ T2 ──→ T3 ──→ T4 ──→ T5
```
