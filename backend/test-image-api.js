import axios from 'axios';

const BASE_URL = 'http://localhost:4000';

// 测试用例
const testCases = [
  {
    name: 'Pool Image - ETH/USDC on Ethereum',
    url: `${BASE_URL}/api/image/pools/ethereum/0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8`,
    type: 'pool'
  },
  {
    name: 'Token Image - USDC on Ethereum',
    url: `${BASE_URL}/api/image/tokens/ethereum/0xa0b86a33e6441b8c4c8c0b8c4c8c0b8c4c8c0b8c`,
    type: 'token'
  },
  {
    name: 'Pool Data API',
    url: `${BASE_URL}/api/image/pools/ethereum/0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8/data`,
    type: 'data'
  },
  {
    name: 'Token Data API',
    url: `${BASE_URL}/api/image/tokens/ethereum/0xa0b86a33e6441b8c4c8c0b8c4c8c0b8c4c8c0b8c/data`,
    type: 'data'
  }
];

async function testAPI() {
  console.log('🧪 Testing Image Generation API...\n');

  for (const testCase of testCases) {
    try {
      console.log(`📋 Testing: ${testCase.name}`);
      console.log(`🔗 URL: ${testCase.url}`);

      const startTime = Date.now();
      const response = await axios.get(testCase.url, {
        timeout: 10000,
        ...(testCase.type === 'data' ? {} : { responseType: 'arraybuffer' })
      });
      const endTime = Date.now();

      console.log(`✅ Status: ${response.status}`);
      console.log(`⏱️  Response Time: ${endTime - startTime}ms`);

      if (testCase.type === 'data') {
        console.log(`📊 Data:`, JSON.stringify(response.data, null, 2));
      } else {
        console.log(`🖼️  Image Size: ${response.data.length} bytes`);
        console.log(`📏 Content-Type: ${response.headers['content-type']}`);
        console.log(`🗄️  Cache-Control: ${response.headers['cache-control']}`);
      }

      console.log('---\n');
    } catch (error) {
      console.log(`❌ Error: ${error.message}`);
      if (error.response) {
        console.log(`📊 Status: ${error.response.status}`);
        console.log(`📄 Response:`, error.response.data);
      }
      console.log('---\n');
    }
  }

  console.log('🎉 Testing completed!');
}

// 运行测试
testAPI().catch(console.error);
