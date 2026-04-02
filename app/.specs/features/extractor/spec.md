# Extractor & CLI Entry Point Specification

## Problem Statement

Não existe botão de download para VSLs hospedadas no Vturb. O vídeo é servido em centenas de pedaços (`.ts`) cujas URLs dependem de dois identificadores críticos: o `accountId` e o `media_id`. Extrair manualmente esses IDs abrindo o DevTools consome tempo e inviabiliza análises massivas. A falta de abstrações cria uma barreira de entrada alta para downloads repetitivos.

## Goals

- [x] Extrair o `accountId` e `media_id` de qualquer URL Vturb válida em menos de 10 segundos.
- [x] Tolerância a falhas: possuir estratégias de resiliência caso a página web altere a estrutura HTML.

## Out of Scope

| Feature     | Reason         |
| ----------- | -------------- |
| Suporte Vimeo/YouTube | Foco estrito em contornar as proteções nativas da convesão do Vturb (ConverteAI). |
| Detecção de DRM | O descritor verificará os dados, descriptografar a midia fica para v2. |

---

## User Stories

### P1: CLI Argument Parsing ⭐ MVP

**User Story**: Como usuário, eu quero passar infinitas URLs de VSLs via console para que eu processe lotes inteiros de uma vez.
**Why P1**: O core do produto é um CLI toll de batch download.
**Acceptance Criteria**:
1. WHEN executado `node download.js <url>` THEN system SHALL popular os argumentos como strings de URLs alvo.
2. WHEN executado sem argumentos THEN system SHALL exibir mensagem de ajuda e finalizar com código erro 1.

**Independent Test**: Rodar script com zero argumentos (deve falhar amigavelmente) e rodar com três (deve engolir as variaveis e listá-las).

---

### P1: Regex Extractor (Fast Path) ⭐ MVP

**User Story**: Como usuário, quero que as VSLs padrões sejam detectadas em menos de 1 segundo para não travar o processo batch.
**Why P1**: É a forma mais barata, silenciosa e rápida de acessar a CDN.
**Acceptance Criteria**:
1. WHEN uma URL é processada THEN system SHALL baixar o HTML base e localizar o link do `player.js`.
2. WHEN obtido o HTML THEN system SHALL minerar o `accountId`.
3. WHEN obtido o JS file THEN system SHALL minerar o `media_id` via RegExp.

**Independent Test**: Disparar a função de extração em uma PWD comum e confirmar assertividade dos UUIDs retornados sem instanciar browser.

---

### P2: Puppeteer X Payload Fallback

**User Story**: Como script, eu quero emular um browser caso a DOM quebre o padrão Regex, garantindo meu download.
**Why P2**: Protege o software contra atualizações silenciosas da infra do Vturb em clientes específicos.
**Acceptance Criteria**:
1. WHEN Método 1 (Regex) falha ou acusa invalidação THEN system SHALL levantar o headless Chromium.
2. WHEN a página carregar THEN system SHALL varrer os `page.on('request')` escutando POSTs finalizados em `a.vturb.net/x`.
3. WHEN o endpoint acima for interceptado THEN system SHALL fazer o parse JSON do Payload Body e expor os IDs.

**Independent Test**: Quebrar a chamada Regex intencionalmente e confirmar que a instância Puppeteer salva as chaves lendo o JSON de telemetria da Vturb.

---

### P3: Puppeteer HLS Stream Fallback

**User Story**: Em casos onde o payload JSON mude a esturutra, eu quero apenas escanear os requests pesados de mídia em HLS.
**Why P3**: Um último e brutal fallback, ele só morre se a CDN mudar o roteamento dos blobs HLS (muito improvável).
**Acceptance Criteria**:
1. WHEN Método 2 lança timeout ou null THEN system SHALL manter a página do puppeteer ativa lendo conexões.
2. WHEN o player web carregar o vídeo THEN system SHALL esperar e isolar o primeiro arquivo requisitado pelo browser terminado na string `.ts`.
3. WHEN capturado o link `.ts` THEN system SHALL particionar o path da URL e retornar os IDs correspondentes.

**Independent Test**: Mesma tática da P2, bloqueando a request simulada do /x, obrigando o scraper a esperar 5 a 10 segundos extras buscando os blobs `.ts`.

---

## Requirement Traceability

| Requirement ID | Story               | Phase  | Status  |
| -------------- | ------------------- | ------ | ------- |
| EXT-01         | P1: Argument Parse  | Design | Pending |
| EXT-02         | P1: API Regex Scrap | Design | Pending |
| EXT-03         | P2: Browser JSON X  | Design | Pending |
| EXT-04         | P3: Browser HLS ts  | Design | Pending |

**Coverage:** 4 total, 0 mapped to tasks, 4 unmapped ⚠️

---

## Success Criteria

- [ ] A extração com o método ótimo (EXT-02) devolve IDs verdadeiros e validados via Regex em < 2 segundos.
- [ ] O CLI entrypoint (EXT-01) reage ativamente à fila de URLs e repassa limpo os links para o Extrator.
