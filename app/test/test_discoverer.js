const { checkSegmentExists, findUpperBound, findExactLimit } = require('./lib/discoverer');

async function testHead() {
  console.log('--- Testing HEAD request ---');
  const validUrl = 'https://www.google.com/'; 
  const invalidUrl = 'https://www.google.com/this-does-not-exist-segment.ts';

  const t1 = Date.now();
  const validResult = await checkSegmentExists(validUrl);
  console.log(`Valid URL returned: ${validResult} (Time: ${Date.now() - t1}ms)`);

  const t2 = Date.now();
  const invalidResult = await checkSegmentExists(invalidUrl);
  console.log(`Invalid URL returned: ${invalidResult} (Time: ${Date.now() - t2}ms)`);
}

async function testUpperBoundAndExactLimit() {
  console.log('\n--- Testing Discovery Flow ---');
  const actualLimit = 237;
  console.log(`Mocking segment limit at: ${actualLimit}`);

  const mockTestIndex = async (index) => {
    console.log(`Testing index: ${index}...`);
    await new Promise(res => setTimeout(res, 5));
    return index <= actualLimit;
  };

  const t1 = Date.now();
  const result = await findUpperBound(mockTestIndex, 50);
  console.log(`Discovered Upper Bound Range: min = ${result.min}, max = ${result.max} (Time: ${Date.now() - t1}ms)`);
  
  if (result.min <= actualLimit && result.max > actualLimit) {
    console.log('✅ Upper Bound Algorithm success!');
  } else {
    console.error('❌ Upper Bound Algorithm failed!');
  }

  const t2 = Date.now();
  const exactCount = await findExactLimit(mockTestIndex, result.min, result.max);
  console.log(`Discovered Exact Limit: ${exactCount} (Time: ${Date.now() - t2}ms)`);

  if (exactCount === actualLimit) {
    console.log('✅ Exact Limit Algorithm (Binary Search) success!');
  } else {
    console.error('❌ Exact Limit Algorithm failed!');
  }
}

async function runTests() {
  await testHead();
  await testUpperBoundAndExactLimit();
}

runTests();
