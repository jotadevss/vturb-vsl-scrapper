const { execFile } = require('child_process');

/**
 * Validates that ffmpeg is available in the system PATH.
 * Executes `ffmpeg -version` and returns the version string on success.
 * Throws a descriptive Error with download link if ffmpeg is not found.
 * 
 * @returns {Promise<string>} The ffmpeg version line (e.g. "ffmpeg version 6.1.1")
 */
function ensureFfmpeg() {
  return new Promise((resolve, reject) => {
    execFile('ffmpeg', ['-version'], { timeout: 5000 }, (err, stdout) => {
      if (err) {
        return reject(new Error(
          'ffmpeg não encontrado no PATH. Instale em: https://ffmpeg.org/download.html'
        ));
      }

      // First line of `ffmpeg -version` contains the version identifier
      const versionLine = stdout.split('\n')[0].trim();
      resolve(versionLine);
    });
  });
}

module.exports = {
  ensureFfmpeg
};
