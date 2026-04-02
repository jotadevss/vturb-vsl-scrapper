const https = require('https');

/**
 * Singleton HTTPS Agent for the Download Pipeline.
 * 
 * Reuses SSL handshakes with the vturb host to save latency and CPU,
 * adhering to the M2 Downloader strict event-loop management.
 */
const keepAliveAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 20, // Strict limit as per TSK-3.1 requirement [REQ: PIPL-01]
});

module.exports = keepAliveAgent;
