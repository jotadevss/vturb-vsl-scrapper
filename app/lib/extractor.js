const https = require('https');
const http = require('http');
const puppeteer = require('puppeteer');

/**
 * Faz uma requisição GET simples e retorna o corpo como string.
 * Inclui cap de redirects para evitar loops infinitos (F-02 Code Review).
 */
function requestGet(url, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https') ? https : http;
    const req = lib.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      }
    }, (res) => {
      // Allow redirect with depth cap
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        if (maxRedirects <= 0) {
          return reject(new Error(`Max redirects exceeded for ${url}`));
        }
        const nextUrl = new URL(res.headers.location, url).href;
        return requestGet(nextUrl, maxRedirects - 1).then(resolve).catch(reject);
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        return reject(new Error(`Status Code: ${res.statusCode} for ${url}`));
      }
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(data));
    });

    req.on('error', reject);
    // Surgical Timeout: Engloba a promise integral e destrói request para não haver fallbacks zumbis
    setTimeout(() => {
      req.destroy();
      reject(new Error(`Timeout de request para ${url}`));
    }, 10000);
  });
}

/**
 * Regex Extractor (Fast Path) — Refatorado
 * 
 * Estratégia em cascata para extrair o mediaId real dos segmentos:
 *   1. Encontra player.js URL no HTML → extrai accountId
 *   2. Baixa player.js e busca CDN URL completa (cdn.converteai.net/{account}/{mediaId})
 *   3. Se não encontrar CDN URL, busca patterns de mediaId/id no JS
 *   4. Como último fallback, usa o ID do path da URL do player.js
 *
 * O ID do path do player.js (/players/{id}/player.js) é o PLAYER ID,
 * que frequentemente difere do MEDIA ID usado nos segmentos da CDN.
 */
async function extractViaRegex(url, htmlContent = null) {
  // Para fins de teste (mock via RAM), aceitamos o HTML direto
  const html = htmlContent || await requestGet(url);

  // 1. Procurar a URL do player.js
  const scriptRegex = /https:\/\/scripts\.converteai\.net\/([a-zA-Z0-9\-]+)\/.*player\.js/i;
  const scriptMatch = html.match(scriptRegex);

  if (!scriptMatch) {
    throw new Error("Formato do player.js ausente no HTML (scripts.converteai.net não encontrado).");
  }

  const playerJsUrl = scriptMatch[0];
  const accountId = scriptMatch[1];

  if (!accountId) {
    throw new Error("Account ID não localizado na URL do player.js.");
  }

  // 2. ALWAYS download player.js to find the real media ID
  const playerJsContent = await requestGet(playerJsUrl);

  let mediaId = null;

  // Strategy A (highest priority): Find CDN URL pattern in player.js
  // Pattern: cdn.converteai.net/{accountId}/{mediaId}/
  // This is the REAL media ID used for actual segment downloads
  const cdnPattern = /cdn\.converteai\.net\/[a-f0-9\-]{36}\/([a-f0-9]{24})/i;
  const cdnMatch = playerJsContent.match(cdnPattern);
  if (cdnMatch && cdnMatch[1]) {
    mediaId = cdnMatch[1];
    return { accountId, mediaId, strategy: 'regex_cdn' };
  }

  // Strategy B: Look for explicit mediaId/id assignments in player.js
  const idPatterns = [
    /mediaId\s*:\s*["']([a-fA-F0-9]{24})["']/i,
    /"mediaId"\s*:\s*"([a-fA-F0-9]{24})"/i,
    /media_id\s*:\s*["']([a-fA-F0-9]{24})["']/i,
    /videoId\s*:\s*["']([a-fA-F0-9]{24})["']/i,
  ];

  for (const pattern of idPatterns) {
    const match = playerJsContent.match(pattern);
    if (match && match[1]) {
      // Verify it's not the same as the player URL ID (which is wrong)
      const playerUrlId = playerJsUrl.match(/\/players\/([a-zA-Z0-9]+)\//)?.[1];
      if (match[1] !== playerUrlId) {
        mediaId = match[1];
        return { accountId, mediaId, strategy: 'regex_config' };
      }
    }
  }

  // Strategy C (fallback): Use the ID from the player.js URL path
  // WARNING: This is often the PLAYER ID, not the MEDIA ID
  // It only works for some accounts where player ID === media ID
  const mediaIdInUrlMatch = playerJsUrl.match(/\/players\/([a-zA-Z0-9]+)\//i);
  if (mediaIdInUrlMatch && mediaIdInUrlMatch[1]) {
    mediaId = mediaIdInUrlMatch[1];
    return { accountId, mediaId, strategy: 'regex_url_fallback' };
  }

  // Strategy D: Last resort — find any 24-char hex ID in player.js
  const genericMatch = playerJsContent.match(/["']([a-fA-F0-9]{24})["']/i);
  if (genericMatch && genericMatch[1]) {
    mediaId = genericMatch[1];
    return { accountId, mediaId, strategy: 'regex_generic' };
  }

  throw new Error("Media ID (ObjectID) não localizado na url ou corpo do player.js.");
}

/**
 * Puppeteer Completo — Multi-Strategy Interceptor
 * 
 * Estratégias (em ordem de prioridade de resolução):
 *   1. .ts segment URL → extrai accountId + mediaId do path CDN
 *   2. JSON telemetry POST → extrai do corpo JSON
 *   3. player.js response body → busca cdn.converteai.net/{account}/{mediaId}
 *
 * Timeout de 25s para dar tempo ao player dinâmico de carregar.
 * Suporta sites com "player swap" (ex: sugarharmon7) onde um script customizado
 * carrega um segundo player.js com o mediaId real.
 */
async function extractViaPuppeteer(url) {
  let browser = null;
  try {
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    
    // Block unnecessary resources BUT keep scripts/media/xhr allowed
    await page.setRequestInterception(true);

    let dataResolved = false;

    const dataPromise = new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        if (!dataResolved) reject(new Error(`Timeout de 25s excedido aguardando métricas ou segmentos em ${url}`));
      }, 25000);

      const tryResolve = (result) => {
        if (dataResolved) return;
        dataResolved = true;
        clearTimeout(timeoutId);
        resolve(result);
      };

      // --- Request interception ---
      page.on('request', (req) => {
        const resourceType = req.resourceType();
        if (['image', 'stylesheet', 'font'].includes(resourceType)) {
          req.abort().catch(() => {});
          return;
        }
        
        const reqUrl = req.url();
        const method = req.method();

        // Strategy 1 (highest priority): .ts segment URL
        if (reqUrl.includes('.ts') && (reqUrl.endsWith('.ts') || reqUrl.includes('.ts?'))) {
          const ids = extractIdsFromCdnUrl(reqUrl);
          if (ids) {
            req.continue().catch(() => {});
            return tryResolve({ ...ids, strategy: 'puppeteer_ts' });
          }
        }

        // Strategy 2: JSON telemetry POST
        if (method === 'POST' && reqUrl.includes('vturb.net/x')) {
          const postData = req.postData();
          if (postData) {
            try {
              const body = JSON.parse(postData);
              const mediaId = body.vi || body.video_id || body.videoId || null;
              const accountId = body.ui || body.user_id || body.accountId || null;
              if (mediaId && accountId) {
                req.continue().catch(() => {});
                return tryResolve({ accountId, mediaId, strategy: 'puppeteer_json' });
              }
            } catch(e) {}
          }
        }

        req.continue().catch(() => {});
      });

      // --- Response interception (for player.js content analysis) ---
      page.on('response', async (res) => {
        if (dataResolved) return;
        const resUrl = res.url();

        // Strategy 3: Intercept ALL player.js responses and scan for CDN URL
        if (resUrl.includes('player.js') && resUrl.includes('converteai.net')) {
          try {
            const body = await res.text();
            const cdnMatch = body.match(/cdn\.converteai\.net\/([a-f0-9\-]{36})\/([a-f0-9]{24})/i);
            if (cdnMatch) {
              tryResolve({
                accountId: cdnMatch[1],
                mediaId: cdnMatch[2],
                strategy: 'puppeteer_playerjs_cdn'
              });
            }
          } catch(e) {
            // Response body not available (e.g., redirect) — ignore
          }
        }
      });
    });

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});

    const result = await dataPromise;
    await browser.close();
    return result;

  } catch (err) {
    if (browser) await browser.close().catch(() => {});
    throw err;
  }
}

/**
 * Helper: extracts accountId (UUID-36) and mediaId (hex-24) from a CDN URL path.
 * Pattern: cdn.converteai.net/{accountId}/{mediaId}/video/{res}/segment_N.ts
 * 
 * @param {string} url
 * @returns {{ accountId: string, mediaId: string } | null}
 */
function extractIdsFromCdnUrl(url) {
  const parts = url.split('/');
  let accountId = null;
  let mediaId = null;
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i];
    if (!mediaId && part.length === 24 && /^[a-fA-F0-9]+$/.test(part)) mediaId = part;
    else if (!accountId && part.length === 36 && /^[a-fA-F0-9\-]+$/.test(part)) accountId = part;
    if (accountId && mediaId) return { accountId, mediaId };
  }
  return null;
}

module.exports = { extractViaRegex, extractViaPuppeteer };

