import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const TOKENLIST_PATH = path.resolve(__dirname, '../backend/src/web/tokenlist.json');

console.log('Analyzing tokenlist.json...\n');

try {
  const data = JSON.parse(fs.readFileSync(TOKENLIST_PATH, 'utf-8'));

  console.log('File Information:');
  console.log('- Name:', data.name);
  console.log('- Version:', JSON.stringify(data.version));
  console.log('- Timestamp:', data.timestamp);
  console.log('- Total Tokens:', data.tokens ? data.tokens.length : 0);

  if (data.tokens && data.tokens.length > 0) {
    console.log('\nChain Distribution:');
    const chains = {};
    data.tokens.forEach((token) => {
      const chain = token.chainId ?? 'unknown';
      chains[chain] = (chains[chain] ?? 0) + 1;
    });

    const sortedChains = Object.entries(chains).sort(([, countA], [, countB]) => countB - countA);
    sortedChains
      .slice(0, 10)
      .forEach(([chain, count], index) => {
        console.log(`  Chain ${chain}: ${count} tokens (${index + 1}/${sortedChains.length})`);
      });

    console.log('\nToken Statistics:');
    const withLogo = data.tokens.filter(({ logoURI }) => logoURI !== undefined && logoURI !== null && logoURI !== '').length;
    const withoutLogo = data.tokens.length - withLogo;
    console.log(`- With Logo: ${withLogo}`);
    console.log(`- Without Logo: ${withoutLogo}`);

    // Check for required fields
    const required = ['chainId', 'address', 'name', 'symbol', 'decimals'];
    const missingFields = [];
    data.tokens.forEach((token, index) => {
      required.forEach((field) => {
        // Check if field is missing (undefined, null, or empty string)
        // Note: 0 and false are valid values for decimals and boolean fields
        const value = token[field];
        if (value === undefined || value === null || value === '') {
          missingFields.push({ tokenIndex: index, field, symbol: token.symbol ?? 'unknown', tokenInfo: token });
        }
      });
    });

    if (missingFields.length > 0) {
      console.log(`\n⚠️  Missing Required Fields: ${missingFields.length} tokens`);
      console.log('First 5 examples:');
      missingFields.slice(0, 5).forEach(({ tokenIndex, field, symbol, tokenInfo }) => {
        console.log(`  Token ${tokenIndex} (${symbol}): missing ${field}`);
        console.log(JSON.stringify(tokenInfo, null, 2));
      });
    } else {
      console.log('\n✅ All tokens have required fields');
    }
  }

  console.log('\n✅ Analysis complete!');
} catch (error) {
  console.error('❌ Error:', error.message);
  process.exit(1);
}

