const axios = require('axios');

const BASE_URL = 'http://localhost:4000/api/image';

// 测试数据
const testPoolAddress = '0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8'; // USDC/ETH pool
const testTokenAddress = '0xa0b86a33e6441b8c4c8c0b8c4c8c0b8c4c8c0b8c'; // 测试 token

async function testTokenInfo() {
  console.log('\n=== 测试 Token 信息获取 ===');
  try {
    const response = await axios.get(`${BASE_URL}/tokens/ethereum/${testTokenAddress}/info`);
    console.log('✅ Token 信息获取成功:', response.data);
  } catch (error) {
    console.log('❌ Token 信息获取失败:', error.response?.data || error.message);
  }
}

async function testPoolData() {
  console.log('\n=== 测试池子数据获取 ===');
  try {
    const response = await axios.get(`${BASE_URL}/pools/ethereum/${testPoolAddress}/data`);
    console.log('✅ 池子数据获取成功:', response.data);
  } catch (error) {
    console.log('❌ 池子数据获取失败:', error.response?.data || error.message);
  }
}

async function testTokenLogo() {
  console.log('\n=== 测试 Token Logo 获取 ===');
  try {
    const response = await axios.get(`${BASE_URL}/tokens/ethereum/${testTokenAddress}`, {
      responseType: 'arraybuffer'
    });
    console.log('✅ Token Logo 获取成功, 大小:', response.data.length, 'bytes');
  } catch (error) {
    console.log('❌ Token Logo 获取失败:', error.response?.data || error.message);
  }
}

async function testPoolBanner() {
  console.log('\n=== 测试池子 Banner 生成 ===');
  try {
    const response = await axios.get(`${BASE_URL}/pools/ethereum/${testPoolAddress}/banner`, {
      responseType: 'arraybuffer'
    });
    console.log('✅ 池子 Banner 生成成功, 大小:', response.data.length, 'bytes');
  } catch (error) {
    console.log('❌ 池子 Banner 生成失败:', error.response?.data || error.message);
  }
}

async function testBatchTokenInfo() {
  console.log('\n=== 测试批量 Token 信息获取 ===');
  try {
    const addresses = [
      '0xa0b86a33e6441b8c4c8c0b8c4c8c0b8c4c8c0b8c',
      '0x6b175474e89094c44da98b954eedeac495271d0f', // DAI
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'  // USDC
    ];

    const response = await axios.post(`${BASE_URL}/tokens/ethereum/batch`, {
      addresses
    });
    console.log('✅ 批量 Token 信息获取成功, 数量:', response.data.length);
    response.data.forEach((token, index) => {
      console.log(`  ${index + 1}. ${token.symbol} (${token.name})`);
    });
  } catch (error) {
    console.log('❌ 批量 Token 信息获取失败:', error.response?.data || error.message);
  }
}

async function runAllTests() {
  console.log('🚀 开始测试所有 API 功能...');

  await testTokenInfo();
  await testPoolData();
  await testTokenLogo();
  await testPoolBanner();
  await testBatchTokenInfo();

  console.log('\n🎉 所有测试完成！');
}

// 运行测试
runAllTests().catch(console.error);
