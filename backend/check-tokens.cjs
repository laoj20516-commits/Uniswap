const fs = require('fs');
const path = require('path');

const dataPath = path.join(__dirname, 'src/web/localTokens.json');
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
// ✅ 支持两种文件格式：数组格式 [token1, token2, ...] 或对象格式 { tokens: [...] }
const tokens = Array.isArray(data) ? data : (data.tokens || []);

const check = (chainId, addr) => {
  const token = tokens.find(t => {
    const tChainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId || 0), 10);
    const tAddr = t.address?.toLowerCase();
    return tChainId === chainId && tAddr === addr.toLowerCase();
  });

  if (token) {
    console.log(`Found: ${chainId}:${addr}`);
    console.log(`  Symbol: ${token.symbol || 'N/A'}`);
    console.log(`  Name: ${token.name || 'N/A'}`);
    console.log(`  Has Project: ${!!token.project}`);
    console.log(`  Has LogoURI: ${!!token.logoURI}`);
    if (token.project) {
      console.log(`  Project ID: ${token.project.id || 'N/A'}`);
      console.log(`  Project Name: ${token.project.name || 'N/A'}`);
    }
  } else {
    console.log(`Not Found: ${chainId}:${addr}`);
  }
};

console.log('Checking tokens...\n');
check(8453, '0x6a091a3406e0073c3cd6340122143009adac0eda');
console.log('');
check(1, '0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf');

