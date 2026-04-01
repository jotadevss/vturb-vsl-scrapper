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
 * Creates a progress tracker with multi-bar management for VSL downloads.
 * Returns a controller object with methods to add/update/finalize bars.
 * Degrades gracefully to console.log in non-TTY environments.
 *
 * @param {number} totalVsls - Number of VSLs in the batch
 * @returns {ProgressController}
 */
function createProgressTracker(totalVsls) {
  const isTTY = Boolean(process.stdout.isTTY);

  // --- Non-TTY fallback: plain console.log, no ANSI ---
  if (!isTTY) {
    return {
      isTTY,
      addVslBar(name, totalSegments) {
        console.log(`[${name}] Starting download: ${totalSegments} segments`);
        return name;
      },
      updateVslBar(barId, completedSegments, totalSegments, speed, eta) {
        const pct = Math.round((completedSegments / totalSegments) * 100);
        console.log(`[${barId}] ${pct}% (${completedSegments}/${totalSegments}) | ${speed} | ETA ${eta}`);
      },
      setVslMerging(barId) {
        console.log(`[${barId}] Merging...`);
      },
      setVslComplete(barId) {
        console.log(`[${barId}] Complete`);
      },
      updateGlobalBar(totalCompleted, totalSegments) {
        const pct = Math.round((totalCompleted / totalSegments) * 100);
        console.log(`[Total] ${pct}% (${totalCompleted}/${totalSegments} segments)`);
      },
      stop() {},
    };
  }

  // --- TTY mode: real multi-bar progress ---
  const multiBar = new cliProgress.MultiBar({
    hideCursor: true,
    clearOnComplete: false,
    stopOnComplete: false,
    barCompleteChar: BAR_COMPLETE_CHAR,
    barIncompleteChar: BAR_INCOMPLETE_CHAR,
    barsize: 25,
    format: VSL_BAR_FORMAT,
  });

  /** @type {Map<string, cliProgress.SingleBar>} */
  const bars = new Map();
  let globalBar = null;

  return {
    isTTY,

    /**
     * Creates an individual progress bar for a VSL.
     * @param {string} name - Display name for the bar
     * @param {number} totalSegments - Total segments to download
     * @returns {string} barId (same as name)
     */
    addVslBar(name, totalSegments) {
      const bar = multiBar.create(totalSegments, 0, {
        name: name.padEnd(12),
        speed: '0 KB/s',
        eta: '--',
      });
      bars.set(name, bar);
      return name;
    },

    /**
     * Updates a VSL bar with current progress and metrics.
     * @param {string} barId
     * @param {number} completedSegments
     * @param {number} totalSegments
     * @param {string} speed - Formatted speed string from MetricsTracker
     * @param {string} eta - Formatted ETA string from MetricsTracker
     */
    updateVslBar(barId, completedSegments, totalSegments, speed, eta) {
      const bar = bars.get(barId);
      if (!bar) return;
      bar.update(completedSegments, { speed, eta });
    },

    /**
     * Transitions a VSL bar to "Merging..." status.
     * @param {string} barId
     */
    setVslMerging(barId) {
      const bar = bars.get(barId);
      if (!bar) return;
      bar.update({ speed: '\u25A0 Merging...', eta: '--' });
    },

    /**
     * Transitions a VSL bar to "Complete" status.
     * @param {string} barId
     */
    setVslComplete(barId) {
      const bar = bars.get(barId);
      if (!bar) return;
      bar.update({ speed: '\u25CF Complete', eta: '' });
    },

    /**
     * Updates the global batch progress bar. Creates it on first call.
     * @param {number} totalCompleted
     * @param {number} totalSegments
     */
    updateGlobalBar(totalCompleted, totalSegments) {
      if (!globalBar) {
        globalBar = multiBar.create(totalSegments, 0, {}, {
          format: GLOBAL_BAR_FORMAT,
        });
      }
      globalBar.update(totalCompleted);
    },

    /**
     * Stops the multi-bar rendering. Call once when all work is done.
     */
    stop() {
      multiBar.stop();
    },
  };
}

/**
 * Tracks download bytes and computes speed, ETA, and total size in real-time.
 * One instance per VSL. No external dependencies — pure calculations.
 */
class MetricsTracker {
  constructor() {
    /** @type {{ timestamp: number, bytes: number }[]} */
    this._samples = [];
    this._totalBytes = 0;
  }

  /**
   * Records a chunk of bytes received at the current timestamp.
   * @param {number} byteCount
   */
  trackBytes(byteCount) {
    this._totalBytes += byteCount;
    this._samples.push({ timestamp: Date.now(), bytes: byteCount });

    // Prune samples older than 3s to bound memory (keep 1s extra for window calc)
    const cutoff = Date.now() - 3000;
    while (this._samples.length > 0 && this._samples[0].timestamp < cutoff) {
      this._samples.shift();
    }
  }

  /**
   * Returns instantaneous speed (bytes in last 2s / 2), formatted as KB/s or MB/s.
   * @returns {string} e.g. "2.3 MB/s" or "450 KB/s"
   */
  getSpeed() {
    const now = Date.now();
    const windowStart = now - 2000;
    let windowBytes = 0;

    for (const s of this._samples) {
      if (s.timestamp >= windowStart) {
        windowBytes += s.bytes;
      }
    }

    const bytesPerSec = windowBytes / 2;
    return MetricsTracker.formatSpeed(bytesPerSec);
  }

  /**
   * Returns ETA based on remaining work and current speed.
   * @param {number} remainingSegments
   * @param {number} avgSegmentSize - Average bytes per segment
   * @returns {string} e.g. "1m 23s" or "< 1s"
   */
  getETA(remainingSegments, avgSegmentSize) {
    const now = Date.now();
    const windowStart = now - 2000;
    let windowBytes = 0;

    for (const s of this._samples) {
      if (s.timestamp >= windowStart) {
        windowBytes += s.bytes;
      }
    }

    const bytesPerSec = windowBytes / 2;
    if (bytesPerSec <= 0) return '--';

    const remainingBytes = remainingSegments * avgSegmentSize;
    const seconds = Math.ceil(remainingBytes / bytesPerSec);
    return MetricsTracker.formatTime(seconds);
  }

  /**
   * Returns total accumulated size in human-readable format.
   * @returns {string} e.g. "45.2 MB" or "1.3 GB"
   */
  getTotalSize() {
    return MetricsTracker.formatSize(this._totalBytes);
  }

  /**
   * Formats bytes/sec into KB/s or MB/s string.
   * @param {number} bytesPerSec
   * @returns {string}
   */
  static formatSpeed(bytesPerSec) {
    if (bytesPerSec >= 1048576) {
      return (bytesPerSec / 1048576).toFixed(1) + ' MB/s';
    }
    return Math.round(bytesPerSec / 1024) + ' KB/s';
  }

  /**
   * Formats seconds into human-readable time string.
   * @param {number} totalSeconds
   * @returns {string}
   */
  static formatTime(totalSeconds) {
    if (totalSeconds < 1) return '< 1s';
    if (totalSeconds < 60) return totalSeconds + 's';
    const min = Math.floor(totalSeconds / 60);
    const sec = totalSeconds % 60;
    return sec > 0 ? `${min}m ${sec}s` : `${min}m`;
  }

  /**
   * Formats byte count into human-readable size string.
   * @param {number} bytes
   * @returns {string}
   */
  static formatSize(bytes) {
    if (bytes >= 1073741824) {
      return (bytes / 1073741824).toFixed(2) + ' GB';
    }
    if (bytes >= 1048576) {
      return (bytes / 1048576).toFixed(1) + ' MB';
    }
    return Math.round(bytes / 1024) + ' KB';
  }
}

module.exports = {
  createProgressTracker,
  MetricsTracker,
  VSL_BAR_FORMAT,
  GLOBAL_BAR_FORMAT,
  BAR_COMPLETE_CHAR,
  BAR_INCOMPLETE_CHAR,
};
