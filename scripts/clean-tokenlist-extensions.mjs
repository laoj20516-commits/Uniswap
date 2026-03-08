import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const TOKENLIST_PATH = path.resolve(__dirname, '../backend/src/web/tokenlist.json');
const BACKUP_PATH = path.resolve(__dirname, '../backend/src/web/tokenlist.json.backup');

/**
 * Check if a value is a primitive (string, boolean, number, null)
 */
function isPrimitive(value) {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    typeof value === 'number'
  );
}

/**
 * Check if a string value meets schema requirements
 * - minLength: 1
 * - maxLength: 42
 */
function isValidPrimitiveString(value) {
  if (typeof value !== 'string') return false;
  return value.length >= 1 && value.length <= 42;
}

/**
 * Check if an object meets ExtensionValueInner1 requirements
 * (must be primitive only)
 */
function isValidExtensionValueInner1(value) {
  return isPrimitive(value) && (typeof value !== 'string' || isValidPrimitiveString(value));
}

/**
 * Check if an object meets ExtensionValueInner0 requirements
 * (primitive or object with max 10 properties, all values must be ExtensionValueInner1)
 */
function isValidExtensionValueInner0(value, depth = 0) {
  if (isPrimitive(value)) {
    return typeof value !== 'string' || isValidPrimitiveString(value);
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const keys = Object.keys(value);
  if (keys.length > 10) return false;

  // Check property names match ExtensionIdentifier pattern (^[\w]+$)
  const identifierPattern = /^[\w]+$/;
  for (const key of keys) {
    if (!identifierPattern.test(key) || key.length < 1 || key.length > 40) {
      return false;
    }
  }

  // All values must be ExtensionValueInner1 (primitive)
  for (const key of keys) {
    if (!isValidExtensionValueInner1(value[key])) {
      return false;
    }
  }

  return true;
}

/**
 * Check if an object meets ExtensionValue requirements
 * (primitive or object with max 10 properties, all values must be ExtensionValueInner0)
 */
function isValidExtensionValue(value, depth = 0) {
  if (isPrimitive(value)) {
    return typeof value !== 'string' || isValidPrimitiveString(value);
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const keys = Object.keys(value);
  if (keys.length > 10) return false;

  // Check property names match ExtensionIdentifier pattern (^[\w]+$)
  const identifierPattern = /^[\w]+$/;
  for (const key of keys) {
    if (!identifierPattern.test(key) || key.length < 1 || key.length > 40) {
      return false;
    }
  }

  // All values must be ExtensionValueInner0
  for (const key of keys) {
    if (!isValidExtensionValueInner0(value[key], depth + 1)) {
      return false;
    }
  }

  return true;
}

/**
 * Check if an extensions object meets ExtensionMap requirements
 * - maxProperties: 10
 * - propertyNames must match ExtensionIdentifier pattern
 * - all values must be ExtensionValue
 */
function isValidExtensionMap(extensions) {
  if (!extensions || typeof extensions !== 'object' || Array.isArray(extensions)) {
    return false;
  }

  const keys = Object.keys(extensions);
  if (keys.length > 10) return false;

  // Check property names match ExtensionIdentifier pattern (^[\w]+$)
  const identifierPattern = /^[\w]+$/;
  for (const key of keys) {
    if (!identifierPattern.test(key) || key.length < 1 || key.length > 40) {
      return false;
    }
  }

  // All values must be ExtensionValue
  for (const key of keys) {
    if (!isValidExtensionValue(extensions[key])) {
      return false;
    }
  }

  return true;
}

/**
 * Clean extensions object to meet schema requirements
 * Returns null if extensions should be removed entirely
 */
function cleanExtensions(extensions) {
  if (!extensions || typeof extensions !== 'object' || Array.isArray(extensions)) {
    return null;
  }

  // If already valid, return as is
  if (isValidExtensionMap(extensions)) {
    return extensions;
  }

  // Try to clean it
  const cleaned = {};
  const keys = Object.keys(extensions);
  const identifierPattern = /^[\w]+$/;
  let validCount = 0;

  for (const key of keys) {
    // Check property name
    if (!identifierPattern.test(key) || key.length < 1 || key.length > 40) {
      continue;
    }

    // Check value
    const value = extensions[key];
    if (isValidExtensionValue(value)) {
      cleaned[key] = value;
      validCount++;
      if (validCount >= 10) break; // maxProperties: 10
    }
  }

  // Return null if no valid extensions remain
  return Object.keys(cleaned).length > 0 ? cleaned : null;
}

/**
 * Clean tokenlist.json by removing invalid extensions
 */
function cleanTokenList() {
  console.log('Cleaning tokenlist.json to meet schema requirements...\n');

  // Create backup
  console.log('Creating backup...');
  if (fs.existsSync(TOKENLIST_PATH)) {
    fs.copyFileSync(TOKENLIST_PATH, BACKUP_PATH);
    console.log(`✅ Backup created: ${BACKUP_PATH}`);
  } else {
    throw new Error(`Tokenlist file not found: ${TOKENLIST_PATH}`);
  }

  // Load tokenlist
  console.log('\nLoading tokenlist...');
  const tokenlistContent = fs.readFileSync(TOKENLIST_PATH, 'utf-8');
  const tokenlist = JSON.parse(tokenlistContent);
  console.log(`✅ Tokenlist loaded`);
  console.log(`   - Total tokens: ${tokenlist.tokens?.length || 0}`);

  // Clean extensions
  console.log('\nCleaning extensions...');
  let cleanedCount = 0;
  let removedCount = 0;
  let totalWithExtensions = 0;

  if (tokenlist.tokens && Array.isArray(tokenlist.tokens)) {
    for (let i = 0; i < tokenlist.tokens.length; i++) {
      const token = tokenlist.tokens[i];
      if (token.extensions) {
        totalWithExtensions++;
        const cleaned = cleanExtensions(token.extensions);
        if (cleaned === null) {
          delete token.extensions;
          removedCount++;
        } else if (cleaned !== token.extensions) {
          token.extensions = cleaned;
          cleanedCount++;
        }
      }
    }
  }

  console.log(`✅ Extensions cleaned:`);
  console.log(`   - Tokens with extensions: ${totalWithExtensions}`);
  console.log(`   - Extensions cleaned: ${cleanedCount}`);
  console.log(`   - Extensions removed: ${removedCount}`);

  // Save cleaned tokenlist
  console.log('\nSaving cleaned tokenlist...');
  fs.writeFileSync(TOKENLIST_PATH, JSON.stringify(tokenlist, null, 2), 'utf-8');
  console.log(`✅ Cleaned tokenlist saved to: ${TOKENLIST_PATH}`);

  return {
    totalTokens: tokenlist.tokens?.length || 0,
    totalWithExtensions,
    cleanedCount,
    removedCount
  };
}

// Run cleaning
try {
  const result = cleanTokenList();
  console.log('\n✅ Cleaning completed successfully!');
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

