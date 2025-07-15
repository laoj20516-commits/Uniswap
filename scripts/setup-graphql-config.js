#!/usr/bin/env node

/**
 * GraphQL 配置设置脚本
 * 用于配置 UNISWAP_V3_SUBGRAPH_URL 环境变量，让后端完全匹配前端 web
 */

const fs = require('fs');
const path = require('path');

// 配置选项
const CONFIG = {
  // 默认子图 URL（您提供的地址）
  DEFAULT_SUBGRAPH_URL: 'http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local',
  
  // 需要配置的文件列表
  FILES: [
    'server/.env',
    'server/.env.production',
    'apps/web/.env',
    'apps/web/.env.production',
  ],
  
  // 环境变量名称映射
  ENV_VARS: {
    // 后端使用的环境变量
    BACKEND: 'UNISWAP_V3_SUBGRAPH_URL',
    // 前端使用的环境变量
    FRONTEND: 'REACT_APP_AWS_API_ENDPOINT',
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
    // 确保目录存在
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
 * 更新环境变量文件
 */
function updateEnvFile(filePath, subgraphUrl) {
  const content = readEnvFile(filePath);
  const lines = content.split('\n');
  
  // 确定环境变量名称
  const isFrontend = filePath.includes('apps/web');
  const envVarName = isFrontend ? CONFIG.ENV_VARS.FRONTEND : CONFIG.ENV_VARS.BACKEND;
  
  // 对于前端，需要设置后端 API 地址
  const envValue = isFrontend ? 'http://localhost:4000' : subgraphUrl;
  
  let updated = false;
  const newLines = lines.map(line => {
    if (line.startsWith(`${envVarName}=`)) {
      updated = true;
      return `${envVarName}=${envValue}`;
    }
    return line;
  });
  
  // 如果没有找到现有配置，添加新的配置
  if (!updated) {
    if (isFrontend) {
      newLines.push(`# 前端 API 端点配置`);
      newLines.push(`# 指向后端服务器，后端再查询 GraphQL 子图`);
      newLines.push(`${envVarName}=${envValue}`);
    } else {
      newLines.push(`# GraphQL 子图配置`);
      newLines.push(`# 使用自部署的 Graph Node 子图，不使用官方子图`);
      newLines.push(`${envVarName}=${envValue}`);
    }
    newLines.push(``);
  }
  
  return newLines.join('\n');
}

/**
 * 验证子图 URL
 */
function validateSubgraphUrl(url) {
  try {
    new URL(url);
    return true;
  } catch (error) {
    return false;
  }
}

/**
 * 主函数
 */
function main() {
  console.log('🔄 开始配置 GraphQL 环境变量...\n');
  
  // 获取子图 URL（从命令行参数或使用默认值）
  const subgraphUrl = process.argv[2] || CONFIG.DEFAULT_SUBGRAPH_URL;
  
  // 验证 URL 格式
  if (!validateSubgraphUrl(subgraphUrl)) {
    console.error('❌ 无效的子图 URL:', subgraphUrl);
    console.error('请提供有效的 URL，例如:');
    console.error('  http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local');
    console.error('  https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3');
    process.exit(1);
  }
  
  console.log(`📡 配置信息:`);
  console.log(`   - 子图 URL: ${subgraphUrl}`);
  console.log(`   - 前端 API 端点: http://localhost:4000`);
  console.log(`   - 后端 GraphQL 客户端: ${subgraphUrl}\n`);
  
  // 同步所有文件
  CONFIG.FILES.forEach(filePath => {
    const fullPath = path.resolve(filePath);
    const updatedContent = updateEnvFile(fullPath, subgraphUrl);
    writeEnvFile(fullPath, updatedContent);
  });
  
  console.log('\n✅ GraphQL 配置完成！');
  console.log('\n📋 配置摘要:');
  console.log(`   - 后端将使用: ${subgraphUrl}`);
  console.log(`   - 前端将请求: http://localhost:4000`);
  console.log(`   - 数据流: 前端 → 后端 → GraphQL 子图`);
  console.log(`   - 更新文件数: ${CONFIG.FILES.length}`);
  
  console.log('\n🚀 下一步:');
  console.log('   1. 启动 Graph Node: docker-compose up -d');
  console.log('   2. 部署子图: cd packages/uniswap-v3-subgraph && yarn deploy:local');
  console.log('   3. 启动后端: cd server && yarn start');
  console.log('   4. 启动前端: cd apps/web && yarn start');
  
  console.log('\n🔍 验证配置:');
  console.log('   - 测试子图: curl http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local');
  console.log('   - 测试后端: curl http://localhost:4000/api/stats');
  console.log('   - 测试前端: 访问 http://localhost:3000');
}

// 运行脚本
if (require.main === module) {
  main();
}

module.exports = {
  updateEnvFile,
  readEnvFile,
  writeEnvFile,
  validateSubgraphUrl,
}; 