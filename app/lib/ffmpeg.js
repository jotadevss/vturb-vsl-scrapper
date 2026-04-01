const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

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

/**
 * Generates a concat demuxer list file for ffmpeg.
 * Creates a `list.txt` inside segmentDir with entries ordered by numeric index.
 * 
 * @param {string} segmentDir - Absolute path to the directory containing .ts segments
 * @param {number} segmentCount - Total number of segments (0-indexed: segment_0 to segment_{count-1})
 * @returns {string} Absolute path to the generated list.txt
 */
function generateConcatList(segmentDir, segmentCount) {
  const lines = [];
  for (let i = 0; i < segmentCount; i++) {
    lines.push(`file 'segment_${i}.ts'`);
  }

  const listPath = path.join(segmentDir, 'list.txt');
  fs.writeFileSync(listPath, lines.join('\n') + '\n', 'utf8');
  return listPath;
}

module.exports = {
  ensureFfmpeg,
  generateConcatList
};
