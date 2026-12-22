/**
 * [已禁用] 本脚本曾根据 packages/uniswap/src/data/rest 扫描生成 routes/connectrpc/index.ts。
 * 现 `index.ts` 为手工维护（EmbeddedWallet 转发、ConversionProxy、异步 /v2 代理等），**禁止执行**。
 * 仍读此文件可参考历史生成逻辑；类型同步请用 `yarn sync:connectrpc-types`。
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

console.error(
  '[generate-connectrpc-endpoints] Disabled: backend/src/routes/connectrpc/index.ts is hand-maintained. Do not run.',
)
process.exit(1)

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FRONTEND_REST_DIR = path.join(__dirname, '../../packages/uniswap/src/data/rest');
const ENDPOINTS_OUTPUT_DIR = path.join(__dirname, '../src/routes/connectrpc');
const ENDPOINTS_INDEX_FILE = path.join(ENDPOINTS_OUTPUT_DIR, 'index.ts');
const TYPES_OUTPUT_FILE = path.join(__dirname, '../src/types/connectrpc.ts');

// ConnectRPC 路径格式: /v2/{package}.{version}.{Service}/{Method}
// 例如: /v2/uniswap.explore.v1.ExploreStatsService/ExploreStats

/**
 * 解析文件，提取 ConnectRPC 服务信息
 */
function parseConnectRpcFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const services = [];

  // 匹配导入语句，例如:
  // import { exploreStats } from '@uniswap/client-explore/dist/uniswap/explore/v1/service-ExploreStatsService_connectquery'
  // import { exploreStats } from '@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery'
  // import { ExploreStatsRequest, ExploreStatsResponse } from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
  // import { ListPositionsRequest, ListPositionsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'

  // 匹配两种格式：
  // 1. service-{ServiceName}_connectquery (explore)
  // 2. api-{ServiceName}_connectquery (pools)
  const connectQueryMatch = content.match(/import\s+{\s*([^}]+)\s*}\s+from\s+['"]@uniswap\/client-(\w+)\/dist\/([^'"]+)\/(?:service|api)-(\w+)_connectquery['"]/);
  const protobufMatch = content.match(/import\s+{\s*([^}]+)\s*}\s+from\s+['"]@uniswap\/client-(\w+)\/dist\/([^'"]+)\/(?:service|api)_pb['"]/);

  if (!connectQueryMatch || !protobufMatch) {
    return null;
  }

  const [, methodNames, packageName, servicePath, serviceName] = connectQueryMatch;
  const [, typeNames, , protobufPath] = protobufMatch;

  // 解析方法名（可能有多个，用逗号分隔）
  const methods = methodNames.split(',').map(m => m.trim());

  // 解析类型名
  const types = typeNames.split(',').map(t => t.trim());

  // 从 servicePath 提取版本和包信息
  // 例如:
  // - uniswap/explore/v1 -> { package: 'uniswap.explore', version: 'v1' }
  // - pools/v1 -> { package: 'pools', version: 'v1' }
  const pathParts = servicePath.split('/');
  const version = pathParts[pathParts.length - 1]; // v1
  const packageParts = pathParts.slice(0, -1); // ['uniswap', 'explore'] or ['pools']
  const packagePrefix = packageParts.join('.'); // 'uniswap.explore' or 'pools'

  // 从 serviceName 提取服务名
  // 例如: ExploreStatsService -> ExploreStatsService
  const fullServiceName = serviceName;

  // 为每个方法生成端点信息
  for (const method of methods) {
    // 查找对应的请求和响应类型
    // 约定: {Method}Request, {Method}Response
    // 例如: exploreStats -> ExploreStatsRequest, ExploreStatsResponse
    const methodNamePascal = method.charAt(0).toUpperCase() + method.slice(1).replace(/([A-Z])/g, '$1');
    const requestType = types.find(t => t.includes('Request') && (t.includes(methodNamePascal) || t.toLowerCase().includes(method.toLowerCase())));
    const responseType = types.find(t => t.includes('Response') && (t.includes(methodNamePascal) || t.toLowerCase().includes(method.toLowerCase())));

    // 构建 ConnectRPC 路径
    // 格式: /v2/{package}.{version}.{Service}/{Method}
    const connectRpcPath = `/v2/${packagePrefix}.${version}.${fullServiceName}/${methodNamePascal}`;

    services.push({
      method,
      methodNamePascal,
      requestType: requestType || `${methodNamePascal}Request`,
      responseType: responseType || `${methodNamePascal}Response`,
      connectRpcPath,
      packageName,
      servicePath,
      serviceName: fullServiceName,
      version,
      packagePrefix,
    });
  }

  return services.length > 0 ? services : null;
}

/**
 * 扫描目录，查找所有 ConnectRPC 文件
 */
function scanConnectRpcFiles(dir) {
  const files = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // 跳过某些目录
      if (!['node_modules', '.git', 'dist', '__generated__'].includes(entry.name)) {
        files.push(...scanConnectRpcFiles(fullPath));
      }
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      files.push(fullPath);
    }
  }

  return files;
}

/**
 * 生成端点处理器代码
 */
function generateEndpointHandler(service) {
  const { method, methodNamePascal, requestType, responseType, connectRpcPath } = service;

  // 生成服务函数名称（例如：getExploreStatsService, listPositionsService）
  // 规则：将方法名转换为 camelCase，然后加上 "Service" 后缀
  // 注意：如果方法名已经是动词开头（如 get, list），保持原样；否则添加 "get" 前缀
  let methodNameCamel = methodNamePascal.charAt(0).toLowerCase() + methodNamePascal.slice(1);

  // 检查是否需要添加 "get" 前缀（如果方法名不是以常见动词开头）
  const verbPrefixes = ['get', 'list', 'search', 'create', 'update', 'delete', 'remove'];
  const needsPrefix = !verbPrefixes.some(prefix => methodNameCamel.startsWith(prefix));

  if (needsPrefix) {
    methodNameCamel = `get${methodNamePascal}`;
  }

  const serviceFunctionName = `${methodNameCamel}Service`;

  // ConnectRPC 使用查询参数传递消息（JSON 编码）
  // 格式: ?connect=v1&encoding=json&message={...}
  const handlerCode = `/**
 * ConnectRPC ${methodNamePascal} endpoint
 *
 * @route GET/POST ${connectRpcPath}
 * @method ${method}
 * @requestType ${requestType}
 * @responseType ${responseType}
 */
app.all('${connectRpcPath}', async (req: express.Request, res: express.Response) => {
  try {
    // ConnectRPC 使用查询参数传递消息（JSON 编码）
    // 格式: ?connect=v1&encoding=json&message={...}
    const { message } = req.query;
    let requestData: Partial<${requestType}> = {};

    // 解析 message 参数（如果存在）
    if (message && typeof message === 'string') {
      try {
        requestData = JSON.parse(decodeURIComponent(message));
      } catch (error) {
        getLogger().warn('Failed to parse ConnectRPC message parameter:', error);
      }
    }

    // 也支持从请求体获取数据（POST 请求）
    if (req.body && Object.keys(req.body).length > 0) {
      requestData = { ...requestData, ...req.body };
    }

    // ConnectRPC 使用 JSON 编码时，需要设置正确的 Content-Type
    res.setHeader('Content-Type', 'application/json');

    // Call service layer
    const response = await ${serviceFunctionName}(requestData);

    res.json(response);
  } catch (error: any) {
    getLogger().error('Error in ConnectRPC ${methodNamePascal}:', error);
    res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});`;

  return {
    handlerCode,
    method,
    methodNamePascal,
    requestType,
    responseType,
    connectRpcPath,
    serviceFunctionName,
  };
}

/**
 * 生成端点文件
 */
function generateEndpointsFromFiles() {
  console.log('🔄 Generating ConnectRPC v2 endpoints from frontend files...\n');

  if (!fs.existsSync(FRONTEND_REST_DIR)) {
    console.error(`❌ Frontend REST directory not found: ${FRONTEND_REST_DIR}`);
    process.exit(1);
  }

  // 扫描所有文件
  const files = scanConnectRpcFiles(FRONTEND_REST_DIR);
  console.log(`📁 Found ${files.length} TypeScript files to scan\n`);

  const allServices = [];
  const typeImports = new Set();

  // 解析每个文件
  for (const file of files) {
    const services = parseConnectRpcFile(file);
    if (services) {
      allServices.push(...services);
      console.log(`✅ Found ${services.length} service(s) in ${path.relative(FRONTEND_REST_DIR, file)}`);
    }
  }

  if (allServices.length === 0) {
    console.warn('⚠️  No ConnectRPC services found in frontend files');
    console.warn('   Make sure files import from @uniswap/client-* packages');
    return;
  }

  console.log(`\n📋 Found ${allServices.length} ConnectRPC service(s) total\n`);

  // 确保输出目录存在
  if (!fs.existsSync(ENDPOINTS_OUTPUT_DIR)) {
    fs.mkdirSync(ENDPOINTS_OUTPUT_DIR, { recursive: true });
  }

  // 生成端点处理器
  const endpoints = allServices.map(generateEndpointHandler);

  // 收集所有类型和服务函数名称
  const serviceFunctionNames = new Set();
  endpoints.forEach(e => {
    typeImports.add(e.requestType);
    typeImports.add(e.responseType);
    if (e.serviceFunctionName) {
      serviceFunctionNames.add(e.serviceFunctionName);
    }
  });

  // 生成 index.ts 文件
  const sortedImports = Array.from(typeImports).sort();
  const sortedServiceFunctions = Array.from(serviceFunctionNames).sort();
  const indexContent = `/**
 * ConnectRPC v2 Endpoints
 *
 * ⚠️  AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
 *
 * This file contains endpoint handlers generated from ConnectRPC service definitions
 * found in packages/uniswap/src/data/rest/*.ts files.
 *
 * To regenerate, run:
 *   yarn generate:connectrpc-endpoints
 *
 * ConnectRPC path format: /v2/{package}.{version}.{Service}/{Method}
 * Examples:
 *   - /v2/uniswap.explore.v1.ExploreStatsService/ExploreStats
 *   - /v2/pools.v1.PoolsService/ListPositions
 */

import express from 'express';
import { getLogger } from '../../utils/logger.js';
import {
${sortedServiceFunctions.length > 0 ? sortedServiceFunctions.map(fn => `  ${fn},`).join('\n') : '  // No service functions to import'}
} from '../../services/connectrpcService.js';
import type {
${sortedImports.length > 0 ? sortedImports.map(t => `  ${t},`).join('\n') : '  // No types to import'}
} from '../../types/connectrpc.js';

/**
 * Register all ConnectRPC v2 endpoints
 * @param app Express application instance
 */
export function registerConnectRpcEndpoints(app: express.Application): void {
${endpoints.map(e => e.handlerCode).join('\n\n')}

  getLogger().info(\`Registered ${endpoints.length} ConnectRPC v2 endpoint(s)\`);
}
`;

  // 写入文件
  fs.writeFileSync(ENDPOINTS_INDEX_FILE, indexContent, 'utf-8');
  console.log(`✅ Generated ${endpoints.length} endpoint handler(s)`);
  console.log(`   Output: ${ENDPOINTS_INDEX_FILE}\n`);

  console.log('📋 Generated endpoints:');
  endpoints.forEach(e => {
    console.log(`   ${e.connectRpcPath.padEnd(70)} (${e.methodNamePascal})`);
  });

  console.log('\n💡 Next steps:');
  console.log('   1. Review generated handlers in server/src/routes/connectrpc/index.ts');
  console.log('   2. Implement business logic for each endpoint');
  console.log('   3. Register router in server/src/index.ts:');
  console.log('      import { registerConnectRpcEndpoints } from "./routes/connectrpc/index.js";');
  console.log('      registerConnectRpcEndpoints(app);');
  console.log('   4. Run: yarn sync:connectrpc-types (to generate type definitions)\n');
}

// Run the generator
try {
  generateEndpointsFromFiles();
} catch (error) {
  console.error('❌ Error generating endpoints:', error);
  process.exit(1);
}

