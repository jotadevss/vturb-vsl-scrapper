const https = require('https');

/**
 * Checks if a specific segment URL exists using a fast HEAD request.
 * Disables native redirects by not implementing auto-follow on 3xx.
 * Keeps strict timeouts (<3s).
 * 
 * @param {string} url - The complete URL of the .ts segment.
 * @returns {Promise<boolean>} - Resolves to true if 200 OK, false if >= 400 (e.g., 403).
 */
function checkSegmentExists(url) {
  return new Promise((resolve) => {
    const options = {
      method: 'HEAD',
      timeout: 2500 // Strict timeout under 3 seconds
    };

    const req = https.request(url, options, (res) => {
      // Drain response in case any body is sent despite HEAD
      res.on('data', () => {});
      res.on('end', () => {
        if (res.statusCode === 200) {
          resolve(true);
        } else if (res.statusCode >= 400) {
          // Status 403 or 404 indicates segment does not exist or is denied
          resolve(false);
        } else {
          // Any other status (like unexpected 3xx) resolves to false 
          // to adhere to the rule of disabling redirects natively.
          resolve(false);
        }
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });

    req.on('error', (err) => {
      // We resolve false rather than rejecting so the algorithm can cleanly halt
      resolve(false);
    });

    req.end();
  });
}

/**
 * Finds the upper bound by jumping exponentially or linearly to discover the ceiling in O(log n) or few requests.
 * 
 * @param {Function} testIndexCb - An async callback `(index) => Promise<boolean>` to test if the index exists.
 * @param {number} startStep - The initial index to jump to (e.g., 50).
 * @returns {Promise<{ min: number, max: number }>} - Returns the bounded range where the threshold lies.
 */
async function findUpperBound(testIndexCb, startStep = 50) {
  let current = startStep;
  let previous = 0;

  while (true) {
    const exists = await testIndexCb(current);
    
    if (exists) {
      // It exists here, so the bound is higher.
      // E.g., we tested 50 and it exists. Next we test 100, then 200...
      previous = current;
      current = current === 0 ? startStep : current * 2;
    } else {
      // Status >= 400. Segment does not exist. Our boundary is between previous and current.
      return { min: previous, max: current };
    }
  }
}

/**
 * Finds the exact last existing segment index using binary search O(log(max - min)).
 * 
 * @param {Function} testIndexCb - An async callback `(index) => Promise<boolean>` to test if the index exists.
 * @param {number} min - The highest known existing index (or 0).
 * @param {number} max - The lowest known non-existing index.
 * @returns {Promise<number>} - The exact count/index of the last valid segment.
 */
async function findExactLimit(testIndexCb, min, max) {
  let left = min;
  let right = max - 1; // max is known to be a 403/invalid boundary
  let highestValid = min;

  while (left <= right) {
    let mid = Math.floor((left + right) / 2);
    let exists = await testIndexCb(mid);

    if (exists) {
      highestValid = mid;
      left = mid + 1; // It exists, so the limit is further right or equal
    } else {
      right = mid - 1; // It doesn't exist, so the limit is strictly to the left
    }
  }

  return highestValid;
}

module.exports = {
  checkSegmentExists,
  findUpperBound,
  findExactLimit
};
