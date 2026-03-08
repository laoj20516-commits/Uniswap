/**
 * Auto-sync Trading API Types
 *
 * This script automatically generates type definitions in server/src/types/tradingApi.ts
 * by directly importing and re-exporting types from the generated Trading API types.
 *
 * Usage:
 *   After updating Trading API schema:
 *     1. cd packages/uniswap && yarn tradingapi:generate
 *     2. cd ../../server && yarn sync:trading-api-types
 *
 * Or add to package.json scripts to run automatically after tradingapi:generate
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SERVER_TYPES_FILE = path.join(__dirname, '../src/types/tradingApi.ts');
const UNISWAP_GENERATED_TYPES_DIR = path.join(__dirname, '../../packages/uniswap/src/data/tradingApi/__generated__/models');

// All types that need to be exported (including endpoint request/response types)
const TYPES_TO_EXPORT = [
  // Basic types
  'GetSwappableTokensResponse',
  'TokenProject',
  'TokenProjectLogo',
  'RequestId',
  'Address',
  'isSpam',
  'tokenSymbol',
  'SafetyLevel',
  'ChainId',
  // Enum types
  'Routing',
  'OrderStatus',
  'TradeType',
  // Request types
  'ApprovalRequest',
  'CheckApprovalLPRequest',
  'ClaimLPFeesRequest',
  'ClaimLPRewardsRequest',
  'CreateLPPositionRequest',
  'CreateSendRequest',
  'CreateSwap5792Request',
  'CreateSwap7702Request',
  'CreateSwapRequest',
  'DecreaseLPPositionRequest',
  'IncreaseLPPositionRequest',
  'IndicativeQuoteRequest',
  'LimitOrderQuoteRequest',
  'MigrateLPPositionRequest',
  'OrderRequest',
  'QuoteRequest',
  'WalletCheckDelegationRequestBody',
  'WalletEncode7702RequestBody',
  // Response types
  'ApprovalResponse',
  'CheckApprovalLPResponse',
  'ClaimLPFeesResponse',
  'ClaimLPRewardsResponse',
  'CreateLPPositionResponse',
  'CreateSendResponse',
  'CreateSwap5792Response',
  'CreateSwap7702Response',
  'CreateSwapResponse',
  'DecreaseLPPositionResponse',
  'Encode7702ResponseBody',
  'GetOrdersResponse',
  'GetSwapsResponse',
  'IncreaseLPPositionResponse',
  'IndicativeQuoteResponse',
  'LimitOrderQuoteResponse',
  'MigrateLPPositionResponse',
  'OrderResponse',
  'QuoteResponse',
  'WalletCheckDelegationResponseBody',
  // Additional types for type assertions (used in response field initialization)
  'Quote',
  'TransactionRequest',
  'IndicativeQuoteToken',
  'DutchQuote',
  'DelegationDetails',
  'ChainDelegationMap',
  'TransactionRequest5792',
];

function checkTypeExists(typeName) {
  const typeFile = path.join(UNISWAP_GENERATED_TYPES_DIR, `${typeName}.ts`);
  return fs.existsSync(typeFile);
}

function isEnumType(typeName) {
  // Check if it's an enum by reading the file
  const typeFile = path.join(UNISWAP_GENERATED_TYPES_DIR, `${typeName}.ts`);
  if (!fs.existsSync(typeFile)) {
    return false;
  }
  const content = fs.readFileSync(typeFile, 'utf-8');
  // Check if it's a pure enum (not a type with nested enum)
  // Types with nested enums should be treated as types, not enums
  if (content.includes('export type') || content.includes('export interface')) {
    return false;
  }
  return content.includes('export enum') || content.includes('export const enum');
}

function extractEnumDefinition(typeName) {
  // Read the enum file and extract the enum definition
  const typeFile = path.join(UNISWAP_GENERATED_TYPES_DIR, `${typeName}.ts`);
  if (!fs.existsSync(typeFile)) {
    return null;
  }
  const content = fs.readFileSync(typeFile, 'utf-8');

  // Check if it's a namespace enum (like LimitOrderQuoteResponse.routing)
  const namespaceMatch = content.match(/export namespace \w+ \{[\s\S]*?export enum \w+ \{[\s\S]*?\}[\s\S]*?\}/);
  if (namespaceMatch) {
    // Extract namespace with enum
    const namespaceDef = namespaceMatch[0].replace(/^export /, '');
    // Extract comments before the namespace if any
    const commentMatch = content.match(/\/\*\*[\s\S]*?\*\/\s*(?=export (type|namespace))/);
    const comment = commentMatch ? commentMatch[0] : '';
    return {
      comment: comment.trim(),
      definition: namespaceDef,
      isNamespace: true,
    };
  }

  // Extract regular enum definition (everything from "export enum" to the closing brace)
  const enumMatch = content.match(/export enum \w+ \{[\s\S]*?\}/);
  if (!enumMatch) {
    return null;
  }

  // Remove the "export" keyword
  const enumDef = enumMatch[0].replace(/^export /, '');

  // Extract comments before the enum if any
  const commentMatch = content.match(/\/\*\*[\s\S]*?\*\/\s*(?=export enum)/);
  const comment = commentMatch ? commentMatch[0] : '';

  return {
    comment: comment.trim(),
    definition: enumDef,
    isNamespace: false,
  };
}

function generateServerTypesFile() {
  console.log('🔄 Generating Trading API types file...\n');

  // Filter types that actually exist
  const existingTypes = TYPES_TO_EXPORT.filter(checkTypeExists);
  const missingTypes = TYPES_TO_EXPORT.filter(t => !checkTypeExists(t));

  if (missingTypes.length > 0) {
    console.warn(`⚠️  Warning: Some types not found: ${missingTypes.join(', ')}\n`);
  }

  // Separate enum types from type-only imports
  const enumTypes = existingTypes.filter(isEnumType);
  const typeOnlyTypes = existingTypes.filter(t => !isEnumType(t));

  // Generate imports (only for types, not enums)
  // Note: In ESM with node16/nodenext module resolution, we need to use .js extension
  // even though the source files are .ts (TypeScript convention)
  const typeImports = typeOnlyTypes
    .map(type => `import type { ${type} } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/${type}.js';`)
    .join('\n');

  // Generate enum definitions (extracted from frontend, but defined independently in backend)
  const enumDefinitions = enumTypes
    .map(type => {
      const enumDef = extractEnumDefinition(type);
      if (!enumDef) {
        console.warn(`⚠️  Warning: Could not extract enum definition for ${type}`);
        return `// TODO: Manually define ${type} enum`;
      }
      return enumDef.comment
        ? `${enumDef.comment}\n${enumDef.definition}`
        : enumDef.definition;
    })
    .join('\n\n');

  // Generate exports
  const typeExports = typeOnlyTypes
    .map(type => `export type { ${type} };`)
    .join('\n');

  const enumExports = enumTypes
    .map(type => `export { ${type} };`)
    .join('\n');

  const output = `/**
 * Trading API Type Definitions
 *
 * ⚠️  AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
 *
 * This file re-exports types from the generated Trading API types in:
 * packages/uniswap/src/data/tradingApi/__generated__/models/
 *
 * To regenerate, run:
 *   yarn sync:trading-api-types
 *
 * Or after updating Trading API schema:
 *   cd packages/uniswap && yarn tradingapi:generate
 *   cd ../../server && yarn sync:trading-api-types
 *
 * Note: Type-only imports are used for types (erased at compile time).
 * Enums are defined independently in this file to avoid runtime import issues.
 */

// Type-only imports from generated Trading API types
${typeImports}

${enumDefinitions ? `// Enum definitions (extracted from frontend, but defined independently in backend)\n// This ensures backend can run without importing frontend TypeScript files\n${enumDefinitions}\n\n` : ''}
// Re-export all types
${typeExports}

${enumExports ? `${enumExports}\n` : ''}
// Helper type for a single swappable token
export type SwappableToken = GetSwappableTokensResponse['tokens'][number];
`;

  // Write the file
  fs.writeFileSync(SERVER_TYPES_FILE, output, 'utf-8');
  console.log(`✅ Generated ${SERVER_TYPES_FILE}`);
  console.log(`   Exported ${existingTypes.length} types (${typeOnlyTypes.length} types, ${enumTypes.length} enums)\n`);
  console.log('💡 Tip: Run this script after updating Trading API schema:');
  console.log('   cd packages/uniswap && yarn tradingapi:generate');
  console.log('   cd ../../server && yarn sync:trading-api-types\n');
}

// Run the sync
try {
  generateServerTypesFile();
} catch (error) {
  console.error('❌ Error generating types:', error);
  process.exit(1);
}
