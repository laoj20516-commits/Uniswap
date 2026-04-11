/**
 * Auto-generate Trading API Endpoints
 *
 * This script automatically generates endpoint handlers from the Trading API OpenAPI schema.
 * It creates route handlers that match the schema definitions exactly.
 *
 * Usage:
 *   After updating Trading API schema:
 *     1. cd packages/uniswap && yarn tradingapi:generate
 *     2. cd ../../backend && yarn generate:trading-api-endpoints
 *
 * Overwrite guard: if index.ts already looks like a hand-implemented router (no schema-stub
 * `// TODO: Implement endpoint logic` markers), the script exits unless you pass `--force` or
 * set TRADING_API_GEN_FORCE=1 (back up / commit first).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 路径需与 backend/src/utils/runtimePaths.ts 的 getTradingApiSchemaPath() 一致（脚本在 build 外独立运行，无法直接引用 TS）
const API_SCHEMA_FILE = path.join(__dirname, '../../packages/uniswap/src/data/tradingApi/api.json');
const ENDPOINTS_OUTPUT_DIR = path.join(__dirname, '../src/routes/tradingApi');
const ENDPOINTS_INDEX_FILE = path.join(ENDPOINTS_OUTPUT_DIR, 'index.ts');

/** Present in every handler this generator emits; absent from the production Trading API router. */
const GENERATOR_STUB_TODO = '// TODO: Implement endpoint logic';

const FORCE_OVERWRITE_IMPLEMENTED =
  process.argv.includes('--force') ||
  process.env.TRADING_API_GEN_FORCE === '1' ||
  process.env.TRADING_API_GEN_FORCE === 'true';

// Ensure output directory exists
if (!fs.existsSync(ENDPOINTS_OUTPUT_DIR)) {
  fs.mkdirSync(ENDPOINTS_OUTPUT_DIR, { recursive: true });
}

/** Wrapped in `backend/src/routes/tradingApi/index.ts` so regenerations keep swap + gas import lines. */
const PRESERVE_IMPORTS_BEGIN = '// @trading-api-generator-preserve:imports-begin';
const PRESERVE_IMPORTS_END = '// @trading-api-generator-preserve:imports-end';

/** Used when there is no prior file or no markers (quote flow needs gas types + helpers). */
const DEFAULT_PRESERVED_SERVICE_IMPORTS = `import { createSwapService, getGasEstimatesForClassicQuote } from './services/swapService.js';
import { DEFAULT_GAS_STRATEGY, type GasEstimate, type GasStrategy } from './services/gasEstimates.js';`;

/**
 * @param {string} existingContent full previous index.ts (may be empty)
 * @returns {string} import lines to inject after the tradingApi type import
 */
function extractPreservedServiceImports(existingContent) {
  if (!existingContent) {
    return DEFAULT_PRESERVED_SERVICE_IMPORTS;
  }
  const i = existingContent.indexOf(PRESERVE_IMPORTS_BEGIN);
  const j = existingContent.indexOf(PRESERVE_IMPORTS_END);
  if (i === -1 || j === -1 || j <= i) {
    return DEFAULT_PRESERVED_SERVICE_IMPORTS;
  }
  const inner = existingContent.slice(i + PRESERVE_IMPORTS_BEGIN.length, j).trim();
  return inner || DEFAULT_PRESERVED_SERVICE_IMPORTS;
}

// Helper function to resolve $ref
function resolveRef(schema, ref) {
  if (!ref || !ref.startsWith('#/')) {
    return null;
  }
  const parts = ref.replace('#/', '').split('/');
  let current = schema;
  for (const part of parts) {
    current = current?.[part];
    if (!current) return null;
  }
  return current;
}

// Helper function to extract type name from $ref
function extractTypeFromRef(ref) {
  if (!ref || !ref.startsWith('#/')) {
    return null;
  }
  const parts = ref.replace('#/', '').split('/');
  return parts[parts.length - 1];
}

function generateEndpointHandler(pathName, method, operation, schema) {
  const operationId = operation.operationId;
  const summary = operation.summary || '';
  const description = operation.description || '';
  const tags = operation.tags || [];
  const requestBody = operation.requestBody;
  const responses = operation.responses || {};
  const parameters = operation.parameters || [];

  // Resolve parameters (handle $ref)
  const resolvedParameters = (parameters || []).map(p => {
    if (p.$ref) {
      const resolved = resolveRef(schema, p.$ref);
      return resolved || p;
    }
    return p;
  });

  // Extract request type from requestBody
  let requestType = 'unknown';
  if (requestBody?.content?.['application/json']?.schema) {
    const requestSchema = requestBody.content['application/json'].schema;
    if (requestSchema.$ref) {
      requestType = extractTypeFromRef(requestSchema.$ref);
    }
  }

  // Extract response type from 200/201 response
  let responseType = 'unknown';
  const successResponse = responses['200'] || responses['201'];
  if (successResponse?.$ref) {
    // Handle response $ref
    const resolvedResponse = resolveRef(schema, successResponse.$ref);
    if (resolvedResponse?.content?.['application/json']?.schema?.$ref) {
      responseType = extractTypeFromRef(resolvedResponse.content['application/json'].schema.$ref);
    }
  } else if (successResponse?.content?.['application/json']?.schema?.$ref) {
    responseType = extractTypeFromRef(successResponse.content['application/json'].schema.$ref);
  }

  // Generate route path (ensure it starts with /v1)
  const routePath = pathName.startsWith('/') ? pathName : `/${pathName}`;
  const fullPath = routePath.startsWith('/v1') ? routePath : `/v1${routePath}`;

  // Helper function to generate required response fields based on response type
  // Returns { fields: string[], additionalTypes: string[] } where additionalTypes are types needed for type assertions
  function getRequiredResponseFields(responseType) {
    const fields = [];
    const additionalTypes = [];
    switch (responseType) {
      case 'GetOrdersResponse':
        fields.push('orders: [], // TODO: Populate with actual orders');
        break;
      case 'GetSwappableTokensResponse':
        fields.push('tokens: [], // TODO: Populate with actual tokens');
        break;
      case 'GetSwapsResponse':
        fields.push('swaps: [], // TODO: Populate with actual swaps');
        break;
      case 'OrderResponse':
        fields.push('orderId: "", // TODO: Generate order ID');
        fields.push('orderStatus: "open" as const, // TODO: Set actual order status');
        break;
      case 'QuoteResponse':
        fields.push('quote: {} as Quote, // TODO: Populate with actual quote');
        additionalTypes.push('Quote');
        fields.push('routing: "CLASSIC" as const, // TODO: Set actual routing');
        fields.push('permitData: null, // TODO: Set permit data if needed');
        break;
      case 'CreateSwapResponse':
        fields.push('swap: {} as TransactionRequest, // TODO: Populate with transaction request');
        additionalTypes.push('TransactionRequest');
        break;
      case 'ApprovalResponse':
        fields.push('approval: {} as TransactionRequest, // TODO: Set approval transaction if needed');
        additionalTypes.push('TransactionRequest');
        fields.push('cancel: {} as TransactionRequest, // TODO: Set cancel transaction if needed');
        break;
      case 'CreateSendResponse':
        fields.push('send: {} as TransactionRequest, // TODO: Populate with transaction request');
        additionalTypes.push('TransactionRequest');
        break;
      case 'CreateSwap5792Response':
        fields.push('from: "0x0000000000000000000000000000000000000000", // TODO: Set from address');
        fields.push('chainId: 1, // TODO: Set chain ID');
        fields.push('calls: [], // TODO: Populate with TransactionRequest5792 array');
        // Note: TransactionRequest5792 type is not needed for type assertion since it's an array
        break;
      case 'CreateSwap7702Response':
        fields.push('swap: {} as TransactionRequest, // TODO: Populate with transaction request');
        additionalTypes.push('TransactionRequest');
        break;
      case 'IndicativeQuoteResponse':
        fields.push('input: {} as IndicativeQuoteToken, // TODO: Populate with input token info');
        additionalTypes.push('IndicativeQuoteToken');
        fields.push('output: {} as IndicativeQuoteToken, // TODO: Populate with output token info');
        fields.push('type: "EXACT_INPUT" as const, // TODO: Set trade type');
        break;
      case 'LimitOrderQuoteResponse':
        fields.push('quote: {} as DutchQuote, // TODO: Populate with Dutch quote');
        additionalTypes.push('DutchQuote');
        fields.push('routing: "LIMIT_ORDER" as const,');
        fields.push('permitData: null, // TODO: Set permit data if needed');
        break;
      case 'Encode7702ResponseBody':
        fields.push('encoded: {} as TransactionRequest, // TODO: Populate with encoded transaction');
        additionalTypes.push('TransactionRequest');
        break;
      case 'WalletCheckDelegationResponseBody':
        fields.push('delegationDetails: {} as Record<string, DelegationDetails>, // TODO: Populate with delegation details');
        additionalTypes.push('DelegationDetails');
        // Note: Record is a TypeScript built-in type, no need to import
        break;
      default:
        // For other types, just add a comment
        break;
    }
    return { fields, additionalTypes };
  }

  // Generate parameter extraction
  const queryParams = resolvedParameters
    .filter(p => p.in === 'query')
    .map(p => {
      const paramName = p.name;
      const required = p.required;
      const paramType = p.schema?.type === 'number' ? 'number' : 'string';
      const defaultValue = p.schema?.default !== undefined ? ` || ${JSON.stringify(p.schema.default)}` : '';

      if (paramType === 'number') {
        const typeSuffix = required ? '' : ' | undefined';
        const valueSuffix = required ? ' : 0' : ' : undefined';
        return `    const ${paramName}: ${paramType}${typeSuffix} = req.query.${paramName} ? parseInt(req.query.${paramName} as string)${defaultValue}${valueSuffix};`;
      } else {
        if (required) {
          return `    const ${paramName}: ${paramType} = (req.query.${paramName}${defaultValue}) as ${paramType};`;
        } else {
          return `    const ${paramName}: ${paramType} | undefined = (req.query.${paramName}${defaultValue}) as ${paramType} | undefined;`;
        }
      }
    })
    .join('\n');

  const pathParams = resolvedParameters
    .filter(p => p.in === 'path')
    .map(p => {
      const paramName = p.name;
      return `    const ${paramName} = req.params.${paramName} as string;`;
    })
    .join('\n');

  // Generate validation code
  const requiredQueryParams = resolvedParameters
    .filter(p => p.in === 'query' && p.required)
    .map(p => {
      const paramName = p.name;
      return `    if (!${paramName}) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: '${paramName} is required',
      });
    }`;
    })
    .join('\n');

  // Generate handler code
  const hasRequestBody = !!requestBody;
  const statusCode = responses['201'] ? '201' : '200';

  // Get required response fields and additional types
  const responseFieldsData = getRequiredResponseFields(responseType);
  const responseFieldsCode = responseFieldsData.fields.length > 0
    ? responseFieldsData.fields.map(field => `      ${field}`).join('\n')
    : '      // No required fields';

  const handlerCode = `/**
 * ${summary}
${description ? ` * ${description.split('\n').map(line => ` * ${line}`).join('\n')}` : ''}
 *
 * @route ${method.toUpperCase()} ${fullPath}
 * @operationId ${operationId}
 * @tags ${tags.join(', ')}
 */
router.${method.toLowerCase()}('${fullPath}', async (req: Request, res: Response) => {
  const startTime = Date.now();
  try {
${queryParams ? queryParams + '\n' : ''}${pathParams ? pathParams + '\n' : ''}${requiredQueryParams ? requiredQueryParams + '\n' : ''}
${hasRequestBody ? `    // Extract and validate request body
    const requestBody: ${requestType} = req.body;

    if (!requestBody) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'Request body is required',
      });
    }

    // Validate request in development or when VALIDATE_RESPONSES=true
    if (process.env.NODE_ENV === 'development' || process.env.VALIDATE_RESPONSES === 'true') {
      if (!validateAndLogRequest(requestBody, '${requestType}', '${operationId}')) {
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: 'Request validation failed. Check server logs for details.',
        });
      }
    }
` : ''}
    // TODO: Implement endpoint logic
    // 1. Process request using requestBody${queryParams ? ', query parameters' : ''}${pathParams ? ', path parameters' : ''}
    // 2. Generate response matching ${responseType} type
    // 3. Add response validation

    // Placeholder response - replace with actual implementation
    const response: ${responseType} = {
      requestId: \`req_\${Date.now()}_\${Math.random().toString(36).slice(2, 11)}\`,
${responseFieldsCode}
      // TODO: Add additional response fields according to ${responseType} schema
    };

    // Validate response in development or when VALIDATE_RESPONSES=true
    if (process.env.NODE_ENV === 'development' || process.env.VALIDATE_RESPONSES === 'true') {
      validateAndLogResponse(response, '${responseType}', '${operationId}');
    }

    const duration = Date.now() - startTime;
    getLogger().info(\`${operationId} completed in \${duration}ms\`);

    res.status(${statusCode}).json(response);
  } catch (error: unknown) {
    const duration = Date.now() - startTime;
    getLogger().error(\`Error in ${operationId} (\${duration}ms):\`, error);

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});
`;

  return {
    handlerName: operationId,
    handlerCode,
    operationId,
    routePath: fullPath,
    method: method.toLowerCase(),
    requestType,
    responseType,
    additionalTypes: responseFieldsData.additionalTypes,
  };
}

function generateEndpointsFromSchema() {
  console.log('🔄 Generating Trading API endpoints from schema...\n');

  if (!fs.existsSync(API_SCHEMA_FILE)) {
    console.error(`❌ API schema file not found: ${API_SCHEMA_FILE}`);
    console.error('   Run: cd packages/uniswap && yarn tradingapi:generate');
    process.exit(1);
  }

  const schema = JSON.parse(fs.readFileSync(API_SCHEMA_FILE, 'utf-8'));
  const paths = schema.paths || {};

  const endpoints = [];
  const typeImports = new Set();

  // Process each path
  for (const [pathName, pathItem] of Object.entries(paths)) {
    // Process each HTTP method
    for (const [method, operation] of Object.entries(pathItem)) {
      if (['get', 'post', 'put', 'delete', 'patch'].includes(method.toLowerCase()) && operation?.operationId) {
        const endpoint = generateEndpointHandler(pathName, method, operation, schema);
        endpoints.push(endpoint);

        // Track types for imports
        if (endpoint.requestType && endpoint.requestType !== 'unknown') {
          typeImports.add(endpoint.requestType);
        }
        if (endpoint.responseType && endpoint.responseType !== 'unknown') {
          typeImports.add(endpoint.responseType);
        }
        // Track additional types needed for type assertions
        if (endpoint.additionalTypes && endpoint.additionalTypes.length > 0) {
          endpoint.additionalTypes.forEach(type => typeImports.add(type));
        }
      }
    }
  }

  // Read existing file to preserve manually added endpoints and marked import blocks
  // Look for content between the last auto-generated endpoint and "export default router;"
  let manualEndpoints = '';
  let needsRandomBytesImport = false;
  let existingContent = '';
  if (fs.existsSync(ENDPOINTS_INDEX_FILE)) {
    existingContent = fs.readFileSync(ENDPOINTS_INDEX_FILE, 'utf-8');

    // Find the section between the last auto-generated endpoint and "export default router;"
    // Auto-generated endpoints end with "});" followed by newlines, then "export default router;"
    // Manual endpoints are anything between the last "});" of auto-generated code and "export default router;"
    const exportDefaultIndex = existingContent.lastIndexOf('export default router;');
    if (exportDefaultIndex !== -1) {
      // Find the last "});" before "export default router;"
      const beforeExport = existingContent.substring(0, exportDefaultIndex);
      const lastAutoGeneratedMatch = beforeExport.match(/(\n\};\s*\n\s*)([\s\S]*?)(\s*export default router;)/);

      if (lastAutoGeneratedMatch && lastAutoGeneratedMatch[2].trim()) {
        manualEndpoints = lastAutoGeneratedMatch[2].trim();
        // Check if manual endpoints use randomBytes
        if (manualEndpoints.includes('randomBytes')) {
          needsRandomBytesImport = true;
        }
        console.log('📝 Preserving manually added endpoints...');
      }
    }
  }

  const preservedServiceImports = extractPreservedServiceImports(existingContent);
  if (existingContent.includes(PRESERVE_IMPORTS_BEGIN) && existingContent.includes(PRESERVE_IMPORTS_END)) {
    console.log('📝 Preserving service imports between @trading-api-generator-preserve:imports markers...');
  }

  const looksLikeImplementedRouter =
    existingContent.length > 4000 && !existingContent.includes(GENERATOR_STUB_TODO);
  if (looksLikeImplementedRouter && !FORCE_OVERWRITE_IMPLEMENTED) {
    console.error(
      '❌ Refusing to overwrite src/routes/tradingApi/index.ts: file looks like a fully implemented router (no schema stub TODO markers).',
    );
    console.error('   Back up or commit, then run:  yarn generate:trading-api-endpoints --force');
    console.error('   Or:  TRADING_API_GEN_FORCE=1 yarn generate:trading-api-endpoints');
    process.exit(1);
  }
  if (looksLikeImplementedRouter && FORCE_OVERWRITE_IMPLEMENTED) {
    console.warn('⚠️  --force / TRADING_API_GEN_FORCE: overwriting implemented router with OpenAPI stubs + preserved import/manual sections.');
  }

  // Generate index file
  const sortedImports = Array.from(typeImports).sort();

  // Add randomBytes import if manual endpoints need it (for CSRF token)
  const additionalImports = needsRandomBytesImport
    ? "import { randomBytes } from 'crypto';\n"
    : '';

  const indexContent = `/**
 * Trading API Endpoints
 *
 * ⚠️  AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
 *
 * This file contains endpoint handlers generated from the Trading API OpenAPI schema.
 *
 * To regenerate, run:
 *   yarn generate:trading-api-endpoints
 *
 * Or after updating Trading API schema:
 *   cd packages/uniswap && yarn tradingapi:generate
 *   cd ../../backend && yarn generate:trading-api-endpoints
 *
 * Note: Manually added endpoints (like /csrf-token) are preserved between regenerations.
 *       Place manual endpoints between the last auto-generated endpoint and "export default router;"
 *
 * Service imports (swap + gasEstimates): wrap lines in index.ts between
 *   // @trading-api-generator-preserve:imports-begin
 *   // @trading-api-generator-preserve:imports-end
 * If markers are missing, defaults include gasEstimates + swapService quote helpers.
 */

import { Router, type Request, type Response } from 'express';
${additionalImports}import { getLogger } from '../../utils/logger.js';
import { validateAndLogResponse, validateAndLogRequest } from '../../utils/validateTradingApiResponse.js';
import type {
${sortedImports.length > 0 ? sortedImports.map(t => `  ${t},`).join('\n') : '  // No types to import'}
} from '../../types/tradingApi.js';

${preservedServiceImports}

const router = Router();

${endpoints.map(e => e.handlerCode).join('\n\n')}

${manualEndpoints ? `\n${manualEndpoints}\n` : ''}

export default router;
`;

  // Write index file
  fs.writeFileSync(ENDPOINTS_INDEX_FILE, indexContent, 'utf-8');

  console.log(`✅ Generated ${endpoints.length} endpoint handlers`);
  console.log(`   Output: ${ENDPOINTS_INDEX_FILE}\n`);

  console.log('📋 Generated endpoints:');
  endpoints.forEach(e => {
    console.log(`   ${e.method.toUpperCase().padEnd(6)} ${e.routePath.padEnd(50)} (${e.operationId})`);
  });

  console.log('\n💡 Next steps:');
  console.log('   1. Review generated handlers in backend/src/routes/tradingApi/index.ts');
  console.log('   2. Implement business logic for each endpoint');
  console.log('   3. Add request/response validation using validateTradingApiResponse utilities');
  console.log('   4. Register router in backend/src/index.ts:');
  console.log('      import tradingApiRouter from "./routes/tradingApi/index.js";');
  console.log('      app.use("/api/proxy/v1", tradingApiRouter);\n');
}

// Run the generator
try {
  generateEndpointsFromSchema();
} catch (error) {
  console.error('❌ Error generating endpoints:', error);
  process.exit(1);
}
