const cliProgress = require('cli-progress');

/**
 * Bar format characters — technical Unicode icons, no emojis.
 */
const BAR_COMPLETE_CHAR = '\u2588';   // █
const BAR_INCOMPLETE_CHAR = '\u2591'; // ░

/**
 * Default format for individual VSL bars.
 * Tokens: {name}, {bar}, {percentage}, {speed}, {eta}
 * Example: ▸ video_1  [████░░░░] 45% | 2.3 MB/s | ETA 32s
 */
const VSL_BAR_FORMAT = '\u25B8 {name}  [{bar}] {percentage}% | {speed} | ETA {eta}';

/**
 * Format for the global batch progress bar.
 * Example: ── Total  [████████░░] 67% | 45/68 segments
 */
const GLOBAL_BAR_FORMAT = '\u2500\u2500 Total   [{bar}] {percentage}% | {value}/{total} segments';

/**
 * Creates a progress tracker instance with a MultiBar container.
 * T6 will add MetricsTracker class to this module.
 * T7 will add controller functions (addVslBar, updateVslBar, etc.).
 *
 * @param {number} totalVsls - Number of VSLs in the batch (used for sizing)
 * @returns {{ multiBar: cliProgress.MultiBar, isTTY: boolean }}
 */
function createProgressTracker(totalVsls) {
  const isTTY = Boolean(process.stdout.isTTY);

  if (!isTTY) {
    // Non-TTY: return a stub — T7 will implement console.log fallback
    return { multiBar: null, isTTY };
  }

  const multiBar = new cliProgress.MultiBar({
    hideCursor: true,
    clearOnComplete: false,
    stopOnComplete: false,
    barCompleteChar: BAR_COMPLETE_CHAR,
    barIncompleteChar: BAR_INCOMPLETE_CHAR,
    barsize: 25,
    format: VSL_BAR_FORMAT,
  });

  return { multiBar, isTTY };
}

module.exports = {
  createProgressTracker,
  VSL_BAR_FORMAT,
  GLOBAL_BAR_FORMAT,
  BAR_COMPLETE_CHAR,
  BAR_INCOMPLETE_CHAR,
};
