const https = require('https');
const fs = require('fs');
const { pipeline } = require('stream');
const { promisify } = require('util');
const keepAliveAgent = require('./keep-alive-agent');

const pipelineAsync = promisify(pipeline);

/**
 * Downloads a single segment directly to disk with O(1) Memory buffer.
 * Utilizes native stream.pipeline to prevent RAM leakages seen in M1.
 * Safely handles timeouts and clears zombie files on any interruption.
 * 
 * @param {string} url - The URL of the segment to download
 * @param {string} destPath - The local filesystem path to write the chunk
 * @param {number} timeoutMs - Timeout for idle socket activity (default: 15s)
 * @returns {Promise<void>} Resolves when the stream is completely written
 */
function downloadSegment(url, destPath, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let settled = false; // Guard: prevents double-call of cleanupAndReject (F-06)

    // Helper to erase partial files on failure to avoid dead storage (Zombie Files)
    const cleanupAndReject = async (err) => {
      if (settled) return;
      settled = true;
      try {
        await fs.promises.unlink(destPath);
      } catch (e) {
        // Suppress warning if file hasn't been created yet
      }
      reject(err);
    };

    const options = {
      agent: keepAliveAgent // Reuses the custom singleton agent limit from TSK-3.1
    };

    const req = https.get(url, options, (res) => {
      if (res.statusCode !== 200) {
        req.destroy(); // Always destroy raw request on non-200 to clear socket immediately
        return cleanupAndReject(new Error(`Download failed with status: ${res.statusCode}`));
      }

      const fileStream = fs.createWriteStream(destPath);
      
      // Native pipe chaining natively protects against unhandled stream memory bounds
      pipelineAsync(res, fileStream)
        .then(() => { settled = true; resolve(); })
        .catch(cleanupAndReject); // Handover pipeline breaks to the cleanup handler
    });

    // Enforce strict idle timeout as demanded by TSK-3.3 (Eventual Silences)
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('Request Timeout exceeded'));
    });

    req.on('error', cleanupAndReject);
  });
}

module.exports = {
  downloadSegment
};
