/**
 * lib/config.js
 * Configurações estáticas, limites de recursos globais e definições de ambiente.
 */
module.exports = {
  // Limites da CDN (ConverteAI) - 16 testado
  GLOBAL_MAX_CONNECTIONS: 16,
  
  // Limites Locais
  MAX_ACTIVE_VSLS: 3,
  WORKERS_PER_VSL: 5,
  
  HEADERS: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    'Accept': '*/*',
    'Origin': 'https://a.vturb.net'
  }
};
