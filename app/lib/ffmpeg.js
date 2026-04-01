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

/**
 * Executes ffmpeg with given args and returns a Promise with stdout/stderr.
 * Internal helper — not exported.
 * 
 * @param {string[]} args - ffmpeg arguments
 * @returns {Promise<{stdout: string, stderr: string}>}
 */
function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    execFile('ffmpeg', args, { timeout: 120000 }, (err, stdout, stderr) => {
      if (err) {
        return reject({ error: err, stderr: stderr || '' });
      }
      resolve({ stdout, stderr });
    });
  });
}

/**
 * Merges .ts segments into a single .mp4 using ffmpeg.
 * Tries concat demuxer first, falls back to pipe-concat on failure.
 * 
 * @param {string} listPath - Absolute path to the concat list.txt
 * @param {string} outputPath - Absolute path for the output .mp4
 * @returns {Promise<{success: boolean, outputPath: string, error?: string}>}
 */
async function mergeSegments(listPath, outputPath) {
  // Strategy 1: concat demuxer
  try {
    await runFfmpeg([
      '-y', '-f', 'concat', '-safe', '0',
      '-i', listPath,
      '-c', 'copy', outputPath
    ]);

    const stat = fs.statSync(outputPath);
    if (stat.size > 0) {
      return { success: true, outputPath };
    }
  } catch (e) {
    // concat demuxer failed — try fallback
  }

  // Strategy 2: pipe-concat fallback
  try {
    const segmentDir = path.dirname(listPath);
    const listContent = fs.readFileSync(listPath, 'utf8');
    const segments = listContent
      .split('\n')
      .filter(line => line.startsWith('file '))
      .map(line => path.join(segmentDir, line.replace(/^file '/, '').replace(/'$/, '')));

    const concatInput = 'concat:' + segments.join('|');

    await runFfmpeg([
      '-y', '-i', concatInput,
      '-c', 'copy', outputPath
    ]);

    const stat = fs.statSync(outputPath);
    if (stat.size > 0) {
      return { success: true, outputPath };
    }

    return { success: false, outputPath, error: 'Output file is 0 bytes after fallback merge' };
  } catch (e) {
    return { success: false, outputPath, error: e.stderr || e.error?.message || 'Unknown merge error' };
  }
}

/**
 * Recursively deletes the segment directory after a successful merge.
 * Non-fatal — returns boolean and logs warning on failure.
 * Never interrupts the pipeline.
 * 
 * @param {string} segmentDir - Absolute path to the directory to delete
 * @returns {Promise<boolean>} true if deleted, false on failure
 */
async function cleanupSegments(segmentDir) {
  try {
    await fs.promises.rm(segmentDir, { recursive: true, force: true });
    return true;
  } catch (err) {
    console.warn(`[cleanup] Falha ao deletar ${segmentDir}: ${err.message}`);
    return false;
  }
}

module.exports = {
  ensureFfmpeg,
  generateConcatList,
  mergeSegments,
  cleanupSegments
};
