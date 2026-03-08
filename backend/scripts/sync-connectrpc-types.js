/**
 * Auto-sync ConnectRPC Types
 *
 * This script automatically generates type definitions in server/src/types/connectrpc.ts
 * by scanning ConnectRPC service definitions in packages/uniswap/src/data/rest/*.ts files
 * and extracting type imports from @uniswap/client-* packages.
 *
 * Usage:
 *   yarn sync:connectrpc-types
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FRONTEND_REST_DIR = path.join(__dirname, '../../packages/uniswap/src/data/rest');
const TYPES_OUTPUT_FILE = path.join(__dirname, '../src/types/connectrpc.ts');

/**
 * 从文件中提取类型导入
 */
function extractTypeImports(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const types = new Set();

  // 匹配导入语句，例如:
  // import { ExploreStatsRequest, ExploreStatsResponse } from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
  // import { ListPositionsRequest, ListPositionsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
  const protobufMatches = content.matchAll(
    /import\s+{\s*([^}]+)\s*}\s+from\s+['"]@uniswap\/client-(\w+)\/dist\/([^'"]+)\/(?:service|api)_pb['"]/g
  );

  for (const match of protobufMatches) {
    const [, typeNames, packageName, servicePath] = match;
    const typeList = typeNames.split(',').map(t => t.trim());
    typeList.forEach(type => {
      // 提取类型名（可能包含别名，例如: Type as Alias 或 type Type）
      // 移除 'type' 修饰符（如果存在）
      let typeName = type.trim();
      if (typeName.startsWith('type ')) {
        typeName = typeName.substring(5).trim();
      }
      // 提取别名前的类型名
      typeName = typeName.split(/\s+as\s+/)[0].trim();
      if (typeName) {
        // 确定是 service_pb 还是 api_pb
        // pools 和 search 使用 api_pb，其他使用 service_pb
        const isApiPb = servicePath.includes('/pools/') || servicePath.includes('/search/');
        const pbFile = isApiPb ? 'api_pb' : 'service_pb';

        types.add({
          typeName,
          packageName,
          servicePath,
          importPath: `@uniswap/client-${packageName}/dist/${servicePath}/${pbFile}.js`,
        });
      }
    });
  }

  return Array.from(types);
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
 * 生成类型文件
 */
function generateTypesFile() {
  console.log('🔄 Generating ConnectRPC types file...\n');

  if (!fs.existsSync(FRONTEND_REST_DIR)) {
    console.error(`❌ Frontend REST directory not found: ${FRONTEND_REST_DIR}`);
    process.exit(1);
  }

  // 扫描所有文件
  const files = scanConnectRpcFiles(FRONTEND_REST_DIR);
  console.log(`📁 Found ${files.length} TypeScript files to scan\n`);

  // 收集所有类型
  const allTypes = new Map(); // typeName -> importInfo

  for (const file of files) {
    const types = extractTypeImports(file);
    types.forEach(type => {
      if (!allTypes.has(type.typeName)) {
        allTypes.set(type.typeName, type);
      }
    });
  }

  if (allTypes.size === 0) {
    console.warn('⚠️  No ConnectRPC types found in frontend files');
    console.warn('   Make sure files import from @uniswap/client-* packages');
    return;
  }

  console.log(`📋 Found ${allTypes.size} unique type(s)\n`);

  // 按包名分组
  const typesByPackage = new Map();
  allTypes.forEach((typeInfo, typeName) => {
    const key = `${typeInfo.packageName}:${typeInfo.servicePath}`;
    if (!typesByPackage.has(key)) {
      typesByPackage.set(key, {
        packageName: typeInfo.packageName,
        servicePath: typeInfo.servicePath,
        importPath: typeInfo.importPath,
        types: [],
      });
    }
    typesByPackage.get(key).types.push(typeName);
  });

  // 生成导入语句
  const imports = Array.from(typesByPackage.values())
    .map(pkg => {
      const sortedTypes = pkg.types.sort();
      return `import type {\n${sortedTypes.map(t => `  ${t},`).join('\n')}\n} from '${pkg.importPath}';`;
    })
    .join('\n\n');

  // 生成导出语句
  const sortedTypeNames = Array.from(allTypes.keys()).sort();
  const exports = sortedTypeNames.map(typeName => `export type { ${typeName} };`).join('\n');

  const output = `/**
 * ConnectRPC Type Definitions
 *
 * ⚠️  AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
 *
 * This file re-exports types from ConnectRPC service definitions found in:
 * packages/uniswap/src/data/rest/*.ts files
 *
 * Types are imported from @uniswap/client-* packages.
 *
 * To regenerate, run:
 *   yarn sync:connectrpc-types
 *
 * Note: Type-only imports are used (erased at compile time).
 */

// Type-only imports from ConnectRPC service definitions
${imports}

// Re-export all types
${exports}
`;

  // 确保输出目录存在
  const outputDir = path.dirname(TYPES_OUTPUT_FILE);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // 写入文件
  fs.writeFileSync(TYPES_OUTPUT_FILE, output, 'utf-8');
  console.log(`✅ Generated ${TYPES_OUTPUT_FILE}`);
  console.log(`   Exported ${allTypes.size} types from ${typesByPackage.size} package(s)\n`);

  console.log('💡 Tip: Run this script after updating ConnectRPC service definitions:');
  console.log('   yarn sync:connectrpc-types\n');
}

// Run the sync
try {
  generateTypesFile();
} catch (error) {
  console.error('❌ Error generating types:', error);
  process.exit(1);
}

