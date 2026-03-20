/**
 * Auto-sync GraphQL Types from types-and-hooks.ts
 *
 * This script automatically generates type definitions in backend/src/types/graphql.ts
 * by extracting types and enums from the frontend generated types-and-hooks.ts file.
 *
 * Usage:
 *   yarn sync:graphql-types
 *
 * Or after updating GraphQL schema:
 *   cd packages/uniswap && yarn graphql:generate
 *   cd ../../server && yarn sync:graphql-types
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TYPES_AND_HOOKS_FILE = path.join(__dirname, '../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts');
const TYPES_DIR = path.join(__dirname, '../src/types');
const OUTPUT_FILE = path.join(TYPES_DIR, 'graphql.ts');
const RESOLVERS_OUTPUT_FILE = path.join(TYPES_DIR, 'graphql.resolvers.ts');
const QUERIES_OUTPUT_FILE = path.join(TYPES_DIR, 'graphql.queries.ts');
const INPUTS_OUTPUT_FILE = path.join(TYPES_DIR, 'graphql.inputs.ts');

/** Path for re-exporting types from frontend. */
const FRONTEND_TYPES_PATH = '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
// Chain 等枚举在 server 内复制定义，避免运行时加载前端 @apollo/client

// Types and enums that should be exported from types-and-hooks.ts
// These are commonly used in server code
const TYPES_TO_EXPORT = [
  // Enums (all enums used in server)
  'Chain',
  'Currency',
  'HistoryDuration',
  'ProtocolVersion',
  'PoolTransactionType',
  'ProtectionResult',
  'ProtectionAttackType',
  'TokenStandard',
  'SafetyLevel',
  'ActivityType',
  'AssetActivitySwitch',
  'TransactionStatus',
  'TransactionType',
  'TransactionDirection',
  'SwapOrderStatus',
  'SwapOrderType',
  'NftStandard',
  'PortfolioValueModifier',
  'PriceSource',
  'HighLow', // Used as PriceHighLowType
  'TokenSortableField',

  // Core types (commonly used)
  'Amount',
  'AmountChange',
  'Image',
  'Token',
  'TokenProject',
  'TokenMarket',
  'TokenBalance',
  'FeeData',
  'BlockaidFees',
  'ProtectionInfo',
  'PoolTransaction',
  'IPool',
  'V2Pair',
  'V3Pool',
  'V4Pool',
  'V3PoolTick',
  'V4PoolTick',
  'V4PoolHook',
  'RewardsCampaign',
  'TimestampedAmount',
  'TimestampedOhlc',
  'TimestampedPoolPrice',
  'ContractInput',
  'CurrencyAmountInput',

  // NFT types
  'NftCollection',
  'NftContract',
  'NftAsset',
  'NftBalance',
  'NftCollectionMarket',
  'NftCollectionEdge',
  'NftCollectionConnection',
  'PageInfo',

  // Portfolio types
  'Portfolio',
  'TokenProjectMarket',

  // Activity types
  'AssetActivity',
  'ActivityDetails',
  'AssetChange',
  'Transaction',
  'TransactionDetails',
  'SwapOrderDetails',
  'OnRampTransactionDetails',
  'OffRampTransactionDetails',
  'TokenTransfer',
  'NftTransfer',
  'TokenApproval',
  'NftApproval',
  'NftApproveForAll',
  'OnRampTransfer',
  'OffRampTransfer',
  'ApplicationContract',
  'NetworkFee',
  'OnRampServiceProvider',
  'OffRampServiceProvider',

  // Utility types
  'Maybe',
  'InputMaybe',
  'Scalars',
];

/**
 * Check if a type exists in the types-and-hooks file
 * Uses regex to ensure exact matches (not partial matches)
 */
function checkTypeExists(typeName, content) {
  // Check for enum - must be exact match: "export enum TypeName" followed by whitespace or {
  const enumRegex = new RegExp(`export enum ${typeName}\\s*[\\{=]`);
  if (enumRegex.test(content)) {
    return { exists: true, isEnum: true };
  }
  // Check for type - must be exact match: "export type TypeName" followed by whitespace, =, or <
  const typeRegex = new RegExp(`export type ${typeName}\\s*[\\{=<]`);
  if (typeRegex.test(content)) {
    return { exists: true, isEnum: false };
  }
  // Check for interface - must be exact match: "export interface TypeName" followed by whitespace, {, or extends
  const interfaceRegex = new RegExp(`export interface ${typeName}\\s*[\\{<]|export interface ${typeName}\\s+extends`);
  if (interfaceRegex.test(content)) {
    return { exists: true, isEnum: false };
  }
  return { exists: false, isEnum: false };
}

/**
 * Extract enum definition
 * Only extracts actual enums, not types
 */
function extractEnumDefinition(typeName, content) {
  // First verify it's actually an enum (not a type) - must be at start of line or after whitespace
  const enumCheckRegex = new RegExp(`^export enum ${typeName}\\s*[\\{=]`, 'm');
  if (!enumCheckRegex.test(content)) {
    return null;
  }

  // Match: export enum TypeName { ... } (handles nested braces)
  // Use a more precise regex that matches the full enum definition
  const enumRegex = new RegExp(`export enum ${typeName}\\s*\\{([^{}]*(?:\\{[^{}]*\\}[^{}]*)*)\\}`, 's');
  const match = content.match(enumRegex);
  if (!match) {
    return null;
  }

  // Extract comments before enum if any (look backwards from the match position)
  const matchIndex = content.indexOf(match[0]);
  const beforeEnum = content.substring(Math.max(0, matchIndex - 500), matchIndex); // Look back up to 500 chars
  const commentMatch = beforeEnum.match(/\/\*\*[\s\S]*?\*\/\s*(?=\s*export enum)/);
  const comment = commentMatch ? commentMatch[0] : '';

  return {
    comment: comment.trim(),
    definition: match[0].replace(/^export /, ''),
    isEnum: true,
  };
}

/**
 * Generate the types file
 */
function generateTypesFile() {
  console.log('🔄 Generating GraphQL types file from types-and-hooks.ts...\n');

  if (!fs.existsSync(TYPES_AND_HOOKS_FILE)) {
    console.error(`❌ types-and-hooks.ts not found: ${TYPES_AND_HOOKS_FILE}`);
    console.error('   Run: cd packages/uniswap && yarn graphql:generate');
    process.exit(1);
  }

  const content = fs.readFileSync(TYPES_AND_HOOKS_FILE, 'utf-8');

  // Auto-detect all exported types and enums from types-and-hooks.ts
  // This ensures we include all types from the actual schema
  const allExportedTypes = new Set();
  const allExportedEnums = new Set();

  // Extract all exported enums
  const enumMatches = content.matchAll(/^export enum (\w+)/gm);
  for (const match of enumMatches) {
    allExportedEnums.add(match[1]);
  }

  // Extract all exported types (excluding generic utility types)
  // Match: export type TypeName = ... or export type TypeName<...> = ... or export type TypeName & ...
  const typeMatches = content.matchAll(/^export type (\w+)(?:\s*[=<&]|$)/gm);
  for (const match of typeMatches) {
    const typeName = match[1];
    // Skip generic utility types that are not schema types
    if (!['Maybe', 'InputMaybe', 'Exact', 'MakeOptional', 'MakeMaybe', 'Omit', 'RequireFields'].includes(typeName)) {
      allExportedTypes.add(typeName);
    }
  }

  // Extract all exported interfaces
  const interfaceMatches = content.matchAll(/^export interface (\w+)/gm);
  for (const match of interfaceMatches) {
    allExportedTypes.add(match[1]);
  }

  // Combine manually specified types with auto-detected types
  // This allows manual override for specific types while auto-including everything else
  const manualTypesSet = new Set(TYPES_TO_EXPORT);
  const allTypes = new Set([...manualTypesSet, ...allExportedTypes, ...allExportedEnums]);

  // Categorize types into different groups
  const coreTypes = []; // Core schema types
  const resolverTypes = []; // Resolver-related types
  const queryTypes = []; // Query/Mutation/Subscription and Args types
  const inputTypes = []; // Input types
  const enumTypes = [];
  const missingTypes = [];

  // Helper function to categorize a type
  function categorizeType(typeName) {
    // Resolver types
    if (typeName.includes('Resolver') || typeName.includes('Resolvers') ||
        typeName === 'ResolverTypeWrapper' || typeName === 'ResolverFn' ||
        typeName === 'Resolver' || typeName === 'SubscriptionResolver' ||
        typeName === 'IsTypeOfResolverFn' || typeName === 'NextResolverFn' ||
        typeName === 'DirectiveResolverFn' || typeName === 'ResolverWithResolve' ||
        typeName.startsWith('Aws_') || typeName.startsWith('Aws')) {
      return 'resolver';
    }
    // Query/Mutation/Subscription and Args types
    if (typeName === 'Query' || typeName === 'Mutation' || typeName === 'Subscription' ||
        typeName.endsWith('Args') || typeName.startsWith('Query') ||
        typeName.startsWith('Mutation') || typeName.startsWith('Subscription')) {
      return 'query';
    }
    // Input types
    if (typeName.endsWith('Input') || typeName.endsWith('FilterInput') ||
        typeName.endsWith('Auth') || typeName.includes('Input')) {
      return 'input';
    }
    // Core types (everything else)
    return 'core';
  }

  // Filter and categorize types that actually exist
  for (const typeName of allTypes) {
    const check = checkTypeExists(typeName, content);
    if (check.exists) {
      if (check.isEnum) {
        enumTypes.push(typeName);
      } else {
        const category = categorizeType(typeName);
        switch (category) {
          case 'resolver':
            resolverTypes.push(typeName);
            break;
          case 'query':
            queryTypes.push(typeName);
            break;
          case 'input':
            inputTypes.push(typeName);
            break;
          default:
            coreTypes.push(typeName);
        }
      }
    } else {
      // Only warn about manually specified types that are missing
      if (manualTypesSet.has(typeName)) {
        missingTypes.push(typeName);
      }
    }
  }

  if (missingTypes.length > 0) {
    console.warn(`⚠️  Warning: Some types not found: ${missingTypes.join(', ')}\n`);
  }

  // Generate enum definitions (extracted from frontend, but defined independently in backend).
  const enumDefinitions = enumTypes
    .map(type => {
      const enumRegex = new RegExp(`export enum ${type}\\s*[\\{=]`);
      if (!enumRegex.test(content)) {
        console.warn(`⚠️  Warning: ${type} is not an enum, skipping enum extraction`);
        return null;
      }
      const enumDef = extractEnumDefinition(type, content);
      if (!enumDef) {
        console.warn(`⚠️  Warning: Could not extract enum definition for ${type}`);
        return null;
      }
      return enumDef.comment
        ? `${enumDef.comment}\n${enumDef.definition}`
        : enumDef.definition;
    })
    .filter(def => def !== null)
    .join('\n\n');

  // Helper function to generate a type file
  function generateTypeFile(filePath, fileName, types, enums, description) {
    if (types.length === 0 && enums.length === 0) {
      return; // Skip empty files
    }

    const typeImports = types
      .map(type => `import type { ${type} } from '${FRONTEND_TYPES_PATH}';`)
      .join('\n');

    const typeExports = types
      .map(type => `export type { ${type} };`)
      .join('\n');

    const enumsToExport = enums;
    const enumExports = enumsToExport
      .map(type => `export { ${type} };`)
      .join('\n');

    // Only include enum definitions in the core file (Chain etc. copied locally to avoid loading @apollo/client at runtime)
    const hasEnumSection = fileName === 'graphql.ts' && enumDefinitions;
    const enumDefs = hasEnumSection
      ? `\n// Enum definitions (extracted from frontend, but defined independently in backend)
// Server 内本地定义，避免运行时加载前端 types-and-hooks（含 @apollo/client）
${enumDefinitions}

`
      : '';

    const output = `/**
 * ${description}
 *
 * ⚠️  AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
 *
 * This file re-exports types from the generated GraphQL types in:
 * packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts
 *
 * To regenerate, run:
 *   yarn sync:graphql-types
 *
 * Or after updating GraphQL schema:
 *   cd packages/uniswap && yarn graphql:generate
 *   cd ../../backend && yarn sync:graphql-types
 *
 * Note: Type-only imports are used for types (erased at compile time).
 * Most enums are defined here (copied from frontend); Chain is re-exported from frontend for consistency.
 */

${typeImports ? `// Type-only imports from generated GraphQL types
${typeImports}

` : ''}${enumDefs}${typeExports ? `// Re-export all types
${typeExports}

` : ''}${enumExports ? `// Re-export all enums
${enumExports}
` : ''}${fileName === 'graphql.ts' ? `
// GraphQL __typename enum (defined in graphqlTypename.ts, not in frontend)
export { GraphQLTypename } from './graphqlTypename.js';
` : ''}`;

    fs.writeFileSync(filePath, output, 'utf-8');
    console.log(`✅ Generated ${filePath}`);
    console.log(`   Exported ${types.length} types${enums.length > 0 ? `, ${enums.length} enums` : ''}`);
  }

  // Ensure output directory exists
  if (!fs.existsSync(TYPES_DIR)) {
    fs.mkdirSync(TYPES_DIR, { recursive: true });
  }

  // Generate core types file (includes enums)
  generateTypeFile(
    OUTPUT_FILE,
    'graphql.ts',
    coreTypes,
    enumTypes,
    'GraphQL Core Type Definitions'
  );

  // Generate resolvers file
  generateTypeFile(
    RESOLVERS_OUTPUT_FILE,
    'graphql.resolvers.ts',
    resolverTypes,
    [],
    'GraphQL Resolver Type Definitions'
  );

  // Generate queries file
  generateTypeFile(
    QUERIES_OUTPUT_FILE,
    'graphql.queries.ts',
    queryTypes,
    [],
    'GraphQL Query/Mutation/Subscription Type Definitions'
  );

  // Generate inputs file
  generateTypeFile(
    INPUTS_OUTPUT_FILE,
    'graphql.inputs.ts',
    inputTypes,
    [],
    'GraphQL Input Type Definitions'
  );

  const totalTypes = coreTypes.length + resolverTypes.length + queryTypes.length + inputTypes.length;
  console.log(`\n📊 Summary: ${totalTypes} types, ${enumTypes.length} enums across 4 files\n`);
  console.log('💡 Tip: Run this script after updating GraphQL schema:');
  console.log('   cd packages/uniswap && yarn graphql:generate');
  console.log('   cd ../../backend && yarn sync:graphql-types\n');
}

// Run the sync
try {
  generateTypesFile();
} catch (error) {
  console.error('❌ Error generating types:', error);
  process.exit(1);
}

