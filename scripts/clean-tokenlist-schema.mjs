import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const TOKENLIST_PATH = path.resolve(__dirname, '../backend/src/web/tokenlist.json');
const BACKUP_PATH = path.resolve(__dirname, '../backend/src/web/tokenlist.json.backup');

/**
 * Clean tokenlist.json to match apps/web/public/tokenlist.schema.json
 * This schema only allows these root-level properties:
 * - name
 * - timestamp
 * - version
 * - tokens
 * - keywords
 * - tags
 * - logoURI
 */
function cleanTokenList() {
  console.log('Cleaning tokenlist.json to match apps/web/public/tokenlist.schema.json...\n');

  // Create backup if it doesn't exist
  if (!fs.existsSync(BACKUP_PATH) && fs.existsSync(TOKENLIST_PATH)) {
    console.log('Creating backup...');
    fs.copyFileSync(TOKENLIST_PATH, BACKUP_PATH);
    console.log(`✅ Backup created: ${BACKUP_PATH}`);
  } else if (fs.existsSync(BACKUP_PATH)) {
    console.log(`ℹ️  Backup already exists: ${BACKUP_PATH}`);
  }

  // Load tokenlist
  console.log('\nLoading tokenlist...');
  if (!fs.existsSync(TOKENLIST_PATH)) {
    throw new Error(`Tokenlist file not found: ${TOKENLIST_PATH}`);
  }
  const tokenlistContent = fs.readFileSync(TOKENLIST_PATH, 'utf-8');
  const tokenlist = JSON.parse(tokenlistContent);
  console.log(`✅ Tokenlist loaded`);
  console.log(`   - Total tokens: ${tokenlist.tokens?.length || 0}`);

  // Allowed root-level properties according to schema
  const allowedRootProperties = new Set([
    'name',
    'timestamp',
    'version',
    'tokens',
    'keywords',
    'tags',
    'logoURI'
  ]);

  // Remove disallowed root-level properties
  console.log('\nCleaning root-level properties...');
  const removedProperties = [];
  const rootKeys = Object.keys(tokenlist);

  for (const key of rootKeys) {
    if (!allowedRootProperties.has(key)) {
      removedProperties.push(key);
      delete tokenlist[key];
    }
  }

  if (removedProperties.length > 0) {
    console.log(`✅ Removed ${removedProperties.length} disallowed root-level property(ies):`);
    removedProperties.forEach(prop => console.log(`   - ${prop}`));
  } else {
    console.log('✅ No disallowed root-level properties found');
  }

  // Validate token addresses (must be Ethereum format: ^0x[a-fA-F0-9]{40}$)
  console.log('\nValidating token addresses...');
  const ethereumAddressPattern = /^0x[a-fA-F0-9]{40}$/;
  let invalidAddressCount = 0;
  const invalidTokens = [];

  if (tokenlist.tokens && Array.isArray(tokenlist.tokens)) {
    for (let i = tokenlist.tokens.length - 1; i >= 0; i--) {
      const token = tokenlist.tokens[i];
      if (token.address && !ethereumAddressPattern.test(token.address)) {
        invalidAddressCount++;
        invalidTokens.push({
          index: i,
          address: token.address,
          symbol: token.symbol || 'unknown',
          name: token.name || 'unknown'
        });
        // Remove tokens with non-Ethereum addresses (e.g., Solana addresses)
        tokenlist.tokens.splice(i, 1);
      }
    }
  }

  if (invalidAddressCount > 0) {
    console.log(`⚠️  Removed ${invalidAddressCount} token(s) with non-Ethereum addresses:`);
    invalidTokens.slice(0, 10).forEach(token => {
      console.log(`   - ${token.symbol} (${token.name}): ${token.address}`);
    });
    if (invalidTokens.length > 10) {
      console.log(`   ... and ${invalidTokens.length - 10} more`);
    }
  } else {
    console.log('✅ All token addresses are valid Ethereum addresses');
  }

  // Validate token names (maxLength: 40)
  console.log('\nValidating token names...');
  let longNameCount = 0;
  if (tokenlist.tokens && Array.isArray(tokenlist.tokens)) {
    for (let i = tokenlist.tokens.length - 1; i >= 0; i--) {
      const token = tokenlist.tokens[i];
      if (token.name && token.name.length > 40) {
        longNameCount++;
        // Truncate name to 40 characters
        token.name = token.name.substring(0, 40);
      }
    }
  }

  if (longNameCount > 0) {
    console.log(`⚠️  Truncated ${longNameCount} token name(s) to 40 characters`);
  } else {
    console.log('✅ All token names are within 40 character limit');
  }

  // Save cleaned tokenlist
  console.log('\nSaving cleaned tokenlist...');
  fs.writeFileSync(TOKENLIST_PATH, JSON.stringify(tokenlist, null, 2), 'utf-8');
  console.log(`✅ Cleaned tokenlist saved to: ${TOKENLIST_PATH}`);
  console.log(`   - Final token count: ${tokenlist.tokens?.length || 0}`);

  return {
    totalTokens: tokenlist.tokens?.length || 0,
    removedProperties,
    invalidAddressCount,
    longNameCount
  };
}

// Run cleaning
try {
  const result = cleanTokenList();
  console.log('\n✅ Cleaning completed successfully!');
  console.log('\nSummary:');
  console.log(`  - Total tokens: ${result.totalTokens}`);
  console.log(`  - Removed root properties: ${result.removedProperties.length}`);
  console.log(`  - Removed non-Ethereum tokens: ${result.invalidAddressCount}`);
  console.log(`  - Truncated long names: ${result.longNameCount}`);
  console.log('\nNext steps:');
  console.log('1. Run validation: node scripts/validate-tokenlist-schema.mjs');
  console.log('2. If validation passes, you can delete the backup file');
  console.log(`   Backup location: ${BACKUP_PATH}`);
  process.exit(0);
} catch (error) {
  console.error('\n❌ Error:', error.message);
  if (error.stack) {
    console.error('\nStack trace:');
    console.error(error.stack);
  }
  process.exit(1);
}

