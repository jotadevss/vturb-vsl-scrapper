const path = require('path');
const fs = require('fs');
const { extractViaRegex, extractViaPuppeteer } = require('./lib/extractor');
const { checkSegmentExists, findUpperBound, findExactLimit } = require('./lib/discoverer');
const { downloadSegment } = require('./lib/downloader');
const { TaskPoolManager } = require('./lib/pool-manager');
const { ensureFfmpeg, generateConcatList, mergeSegments, cleanupSegments } = require('./lib/ffmpeg');
const { createProgressTracker, MetricsTracker } = require('./lib/progress');
const config = require('./lib/config');

// Pool global de downloads — compartilhado entre todas as VSLs
const downloadPool = new TaskPoolManager(config.GLOBAL_MAX_CONNECTIONS);

// Global segment counters for the batch progress bar
let globalCompleted = 0;
let globalTotalSegments = 0;

/**
 * Master fallback pipeline for extraction
 */
async function extractIds(url) {
  try {
    return await extractViaRegex(url);
  } catch (errRegex) {
    try {
      return await extractViaPuppeteer(url);
    } catch (errFallback) {
      throw new Error(`Falha no Fallback Completo para extrair a URL. Causas relativas:
 - Regex exception: ${errRegex.message}
 - Puppeteer exception: ${errFallback.message}`);
    }
  }
}

/**
 * Builds the CDN segment URL for a given accountId, mediaId, and segment index.
 * Pattern: https://cdn.converteai.net/{accountId}/{mediaId}/video/720p/segment_{N}.ts
 */
function buildSegmentUrl(accountId, mediaId, index) {
  return `https://cdn.converteai.net/${accountId}/${mediaId}/video/720p/segment_${index}.ts`;
}

/**
 * Step 2: Uses Discoverer (binary search) to find total N segments.
 * Returns the exact index of the last valid segment.
 */
async function discoverSegmentCount(accountId, mediaId) {
  const testIndex = (index) => checkSegmentExists(buildSegmentUrl(accountId, mediaId, index));

  // First, verify segment_0 exists at all
  const zeroExists = await testIndex(0);
  if (!zeroExists) {
    throw new Error(`segment_0.ts não encontrado para mediaId=${mediaId}. O vídeo pode não existir ou a CDN bloqueou.`);
  }

  // TSK-2.2: Exponential upper bound search
  const bounds = await findUpperBound(testIndex, 50);
  
  // TSK-2.3: Binary narrowing to find exact last segment
  const lastIndex = await findExactLimit(testIndex, bounds.min, bounds.max);
  
  return lastIndex;
}

/**
 * Full pipeline for a single VSL:
 *   1) Extract accountId + mediaId
 *   2) Discover total segments via binary search
 *   3) Download all segments through global pool with progress tracking
 *   4) Merge segments via ffmpeg concat demuxer
 *   5) Cleanup temporary .ts files
 *
 * @param {string} url - VSL page URL
 * @param {number} index - 0-based index in the batch
 * @param {object} tracker - ProgressController from createProgressTracker()
 * @returns {object|null} Result object or null on failure
 */
async function processVsl(url, index, tracker) {
  const vslName = `video_${index + 1}`;

  // Step 1: Extract IDs
  let ids;
  try {
    ids = await extractIds(url);
  } catch (err) {
    console.error(`  [${vslName}] Extraction failed: ${err.message}`);
    return null;
  }

  // Step 2: Discover total segments via binary search
  let lastSegmentIndex;
  try {
    lastSegmentIndex = await discoverSegmentCount(ids.accountId, ids.mediaId);
  } catch (err) {
    console.error(`  [${vslName}] Discovery failed: ${err.message}`);
    return null;
  }
  const totalSegments = lastSegmentIndex + 1;

  // Register this VSL's segments in the global counter
  globalTotalSegments += totalSegments;

  // Prepare temp output directory: ./downloads/{mediaId}/
  const segmentDir = path.join(process.cwd(), 'downloads', ids.mediaId);
  fs.mkdirSync(segmentDir, { recursive: true });

  // Create progress bar for this VSL
  const barId = tracker.addVslBar(vslName, totalSegments);
  const metrics = new MetricsTracker();

  // Step 3: Create segment URL array and enqueue downloads
  const segments = [];
  for (let i = 0; i <= lastSegmentIndex; i++) {
    segments.push({
      url: buildSegmentUrl(ids.accountId, ids.mediaId, i),
      dest: path.join(segmentDir, `segment_${i}.ts`)
    });
  }

  let completed = 0;
  let errors = 0;

  const downloadPromises = segments.map((seg) =>
    downloadPool.enqueue(async () => {
      try {
        await downloadSegment(seg.url, seg.dest);
        completed++;
        globalCompleted++;

        // Track bytes for speed/ETA calculation
        try {
          const stat = fs.statSync(seg.dest);
          metrics.trackBytes(stat.size);
        } catch (_) {
          // stat failed — non-fatal, skip metrics for this segment
        }

        // Compute average segment size for ETA
        const avgSize = metrics._totalBytes / completed;
        const remaining = totalSegments - completed;
        const speed = metrics.getSpeed();
        const eta = metrics.getETA(remaining, avgSize);

        // Update individual bar
        tracker.updateVslBar(barId, completed, totalSegments, speed, eta);

        // Update global bar
        tracker.updateGlobalBar(globalCompleted, globalTotalSegments);
      } catch (err) {
        errors++;
      }
    })
  );

  // Await all segment downloads
  await Promise.all(downloadPromises);

  // Step 4: Merge via ffmpeg
  const outputPath = path.join(process.cwd(), 'downloads', `${vslName}.mp4`);
  tracker.setVslMerging(barId);

  const listPath = generateConcatList(segmentDir, totalSegments);
  const mergeResult = await mergeSegments(listPath, outputPath);

  if (!mergeResult.success) {
    console.error(`  [${vslName}] Merge failed: ${mergeResult.error}`);
    // Retain .ts files for manual recovery
    tracker.setVslComplete(barId);
    return {
      ...ids,
      totalSegments,
      downloaded: completed,
      errors,
      outputDir: segmentDir,
      merged: false,
    };
  }

  // Step 5: Cleanup temporary segments
  await cleanupSegments(segmentDir);
  tracker.setVslComplete(barId);

  return {
    ...ids,
    totalSegments,
    downloaded: completed,
    errors,
    outputPath: mergeResult.outputPath,
    totalSize: metrics.getTotalSize(),
    merged: true,
  };
}

/**
 * Modo Sequencial (≤ 10 VSLs): for..of síncrono.
 * 100% de dedicação do pool para completude linear de cada VSL.
 */
async function runSequential(urls, tracker) {
  const results = [];
  for (const [index, url] of urls.entries()) {
    const result = await processVsl(url, index, tracker);
    results.push(result);
  }
  return results;
}

/**
 * Modo Paralelo (> 10 VSLs): balanceamento pareado via Pool.
 */
async function runParallel(urls, tracker) {
  const vslPool = new TaskPoolManager(config.MAX_ACTIVE_VSLS);
  const promises = urls.map((url, index) =>
    vslPool.enqueue(() => processVsl(url, index, tracker))
  );
  return Promise.all(promises);
}

/**
 * Vturb VSL Batch Downloader
 * Entry point — Pipeline Master (T8 rewrite)
 *
 * Full pipeline per VSL:
 *   1) Extract accountId + mediaId (Regex → Puppeteer fallback)
 *   2) Discover total segments via binary search (HEAD)
 *   3) Download segments through global pool with progress bars
 *   4) Merge segments via ffmpeg concat demuxer
 *   5) Cleanup temporary .ts files
 */
async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error("Uso: node download.js <url...>");
    process.exit(1);
  }

  // T9: Fail-fast — abort before any download if ffmpeg is unavailable
  try {
    const ffmpegVersion = await ensureFfmpeg();
    console.log(`▸ ffmpeg detected: ${ffmpegVersion}`);
  } catch (err) {
    console.error(`[FATAL] ${err.message}`);
    process.exit(1);
  }

  console.log(`Vturb Batch VSL Downloader \u2500\u2500 ${args.length} URL(s)\n`);

  const startTime = Date.now();

  // Create progress tracker for the batch
  const tracker = createProgressTracker(args.length);

  const THRESHOLD = 10;
  const results = args.length <= THRESHOLD
    ? await runSequential(args, tracker)
    : await runParallel(args, tracker);

  // Stop progress bars before printing summary
  tracker.stop();

  // T10: Aggregate metrics for final summary
  const successResults = results.filter(Boolean);
  const successCount = successResults.length;
  const failCount = args.length - successCount;
  const mergedCount = successResults.filter(r => r.merged).length;
  const totalDownloaded = successResults.reduce((sum, r) => sum + r.downloaded, 0);
  const totalErrors = successResults.reduce((sum, r) => sum + r.errors, 0);
  const elapsedSec = Math.round((Date.now() - startTime) / 1000);
  const elapsedStr = MetricsTracker.formatTime(elapsedSec);

  // Collect total size strings from results
  const sizeList = successResults
    .filter(r => r.totalSize)
    .map(r => r.totalSize);
  const totalSizeDisplay = sizeList.length > 0 ? sizeList.join(' + ') : 'N/A';

  // T10: Final summary with technical icons, no emojis
  const sep = '\u2500'.repeat(50);
  console.log(`\n${sep}`);
  console.log(`  \u25B8 VSLs:       ${successCount}/${args.length} processadas (${mergedCount} merged)`);
  console.log(`  \u25B8 Segmentos:  ${totalDownloaded} baixados | ${totalErrors} erros`);
  console.log(`  \u25B8 Tamanho:    ${totalSizeDisplay}`);
  console.log(`  \u25B8 Tempo:      ${elapsedStr}`);
  console.log(`${sep}`);

  // Exit code: 0 if all VSLs OK, 1 if any failed
  if (failCount > 0 || totalErrors > 0) {
    process.exit(1);
  }
}

main().catch(console.error);
