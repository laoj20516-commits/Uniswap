#!/usr/bin/env node

/**
 * GraphQL 直连配置脚本
 * 用于配置 REACT_APP_UNISWAP_V3_SUBGRAPH 环境变量，让前端直接连接 GraphQL 子图
 */

const fs = require('fs');
const path = require('path');

// 配置选项
const CONFIG = {
  // 默认子图 URL（匹配前端期望的路径）
  DEFAULT_SUBGRAPH_URL: 'http://localhost:8000/subgraphs/name/uniswap/uniswap-v3',
  
  // 需要配置的文件列表
  FILES: [
    'backend/.env',
    'backend/.env.production',
    'apps/web/.env',
    'apps/web/.env.production',
  ],
  
  // 环境变量名称映射
  ENV_VARS: {
    // 后端使用的环境变量
    BACKEND: 'UNISWAP_V3_SUBGRAPH_URL',
    // 前端直连子图的环境变量
    FRONTEND_DIRECT: 'REACT_APP_UNISWAP_V3_SUBGRAPH',
  }
};

/**
 * 读取环境变量文件
 */
function readEnvFile(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf8');
    }
    return '';
  } catch (error) {
    console.warn(`⚠️  无法读取文件 ${filePath}:`, error.message);
    return '';
  }
}

/**
 * 写入环境变量文件
 */
function writeEnvFile(filePath, content) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`✅ 已更新: ${filePath}`);
  } catch (error) {
    console.error(`❌ 无法写入文件 ${filePath}:`, error.message);
  }
}

/**
 * 设置或替换环境变量
 */
function setOrReplaceEnv(content, key, value) {
  const lines = content.split('\n');
  let found = false;
  
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith(`${key}=`)) {
      lines[i] = `${key}=${value}`;
      found = true;
      break;
    }
  }
  
  if (!found) {
    lines.push(`${key}=${value}`);
  }
  
  return lines.join('\n');
}

/**
 * 配置环境变量
 */
function configureEnv() {
  const subgraphUrl = process.argv[2] || CONFIG.DEFAULT_SUBGRAPH_URL;
  
  console.log('🔧 开始配置 GraphQL 直连环境变量...\n');
  console.log(`📡 子图 URL: ${subgraphUrl}`);
  console.log(`🔗 模式: 前端直连子图\n`);
  
  CONFIG.FILES.forEach(filePath => {
    let content = readEnvFile(filePath);
    
    if (filePath.includes('backend/')) {
      // 后端配置
      content = setOrReplaceEnv(content, CONFIG.ENV_VARS.BACKEND, subgraphUrl);
      console.log(`  后端: ${CONFIG.ENV_VARS.BACKEND}=${subgraphUrl}`);
    } else if (filePath.includes('apps/web/')) {
      // 前端配置 - 直连子图
      content = setOrReplaceEnv(content, CONFIG.ENV_VARS.FRONTEND_DIRECT, subgraphUrl);
      console.log(`  前端: ${CONFIG.ENV_VARS.FRONTEND_DIRECT}=${subgraphUrl}`);
    }
    
    writeEnvFile(filePath, content);
  });
  
  console.log('\n📋 配置说明:');
  console.log('✅ 直连模式: 前端 → 子图');
  console.log('   - 前端使用 REACT_APP_UNISWAP_V3_SUBGRAPH 直接查询子图');
  console.log('   - 绕过后端，直接访问 GraphQL 子图');
  console.log('   - 需要确保前端能直接访问子图地址');
  console.log('   - 后端也配置相同的子图地址作为备用');
  
  console.log('\n🚀 下一步:');
  console.log('   1. 启动 Graph Node: docker-compose up -d');
  console.log('   2. 验证配置: yarn test:graphql');
  console.log('   3. 测试连接: yarn test:graphql-connection');
  console.log('   4. 启动前端: cd apps/web && yarn start');
}

/**
 * 主函数
 */
function main() {
  console.log('🔄 开始配置 GraphQL 直连模式...\n');
  
  // 获取子图 URL（从命令行参数或使用默认值）
  const subgraphUrl = process.argv[2] || CONFIG.DEFAULT_SUBGRAPH_URL;
  
  // 验证 URL 格式
  try {
    new URL(subgraphUrl);
  } catch (error) {
    console.error('❌ 无效的子图 URL:', subgraphUrl);
    console.error('请提供有效的 URL，例如:');
    console.error('  http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local');
    console.error('  https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3');
    process.exit(1);
  }
  
  configureEnv();
  
  console.log('\n✅ GraphQL 直连配置完成！');
  console.log('\n📋 配置摘要:');
  console.log(`   - 前端直连: ${subgraphUrl}`);
  console.log(`   - 后端备用: ${subgraphUrl}`);
  console.log(`   - 数据流: 前端 → GraphQL 子图`);
  console.log(`   - 更新文件数: ${CONFIG.FILES.length}`);
  
  console.log('\n🔍 验证配置:');
  console.log('   - 测试子图: curl ' + subgraphUrl);
  console.log('   - 测试前端: cd apps/web && yarn start');
  console.log('   - 访问应用: http://localhost:3000');
}

// 运行脚本
if (require.main === module) {
  main();
}

module.exports = {
  configureEnv,
  setOrReplaceEnv,
}; 