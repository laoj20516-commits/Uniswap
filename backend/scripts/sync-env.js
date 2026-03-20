import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function syncSubgraphEnv() {
  console.log('🔄 同步子图环境变量...\n');

  try {
    // 读取 .subgraph-env 文件
    const subgraphEnvPath = path.join(__dirname, '../../packages/uniswap-v3-subgraph/.subgraph-env');
    const serverEnvPath = path.join(__dirname, '../../.env.defaults');
    const frontendEnvPath = path.join(__dirname, '../../apps/web/.env');

    if (!fs.existsSync(subgraphEnvPath)) {
      console.error('❌ 找不到 .subgraph-env 文件:', subgraphEnvPath);
      return false;
    }

    const subgraphEnvContent = fs.readFileSync(subgraphEnvPath, 'utf8');
    const lines = subgraphEnvContent.split('\n');

    // 查找 V3_SUBGRAPH_NAME 并构建 UNISWAP_V3_SUBGRAPH_URL
    let subgraphName = null;
    for (const line of lines) {
      if (line.startsWith('V3_SUBGRAPH_NAME=')) {
        subgraphName = line.split('=')[1].replace(/"/g, '');
        break;
      }
    }

    if (!subgraphName) {
      console.error('❌ 在 .subgraph-env 中找不到 V3_SUBGRAPH_NAME');
      return false;
    }

    // 根据环境构建不同的子图 URL
    const isProduction = process.env.NODE_ENV === 'production';
    
    let subgraphUrl;
    if (isProduction) {
      // 生产环境：使用真实域名
      const productionDomain = process.env.PRODUCTION_DOMAIN || 'yourdomain.com';
      subgraphUrl = `https://${productionDomain}/subgraphs/name/uniswap/${subgraphName}`;
    } else {
      // 开发环境：使用 localhost
      subgraphUrl = `http://localhost:8000/subgraphs/name/uniswap/${subgraphName}`;
    }

    console.log('✅ 找到子图 URL:', subgraphUrl);
    console.log('🌍 环境:', isProduction ? 'production' : 'development');

    // 同步后端环境变量
    await syncBackendEnv(serverEnvPath, subgraphUrl, isProduction);
    
    // 同步前端环境变量
    await syncFrontendEnv(frontendEnvPath, subgraphUrl, isProduction);

    console.log('✅ 环境变量同步完成!');
    return true;

  } catch (error) {
    console.error('❌ 同步失败:', error.message);
    return false;
  }
}

async function syncBackendEnv(serverEnvPath, subgraphUrl, isProduction) {
  console.log('📁 同步后端环境变量...');

    // 读取现有的 server/.env 文件
    let serverEnvContent = '';
    if (fs.existsSync(serverEnvPath)) {
      serverEnvContent = fs.readFileSync(serverEnvPath, 'utf8');
      console.log('📁 找到现有的 server/.env 文件');
    } else {
      console.log('📁 创建新的 server/.env 文件');
    }

  // 更新或添加环境变量
    const envLines = serverEnvContent.split('\n');
  
  // 更新 UNISWAP_V3_SUBGRAPH_URL
  updateEnvVariable(envLines, 'UNISWAP_V3_SUBGRAPH_URL', subgraphUrl);
  
  // 根据环境设置不同的变量
  if (isProduction) {
    updateEnvVariable(envLines, 'PRODUCTION_SUBGRAPH_URL', subgraphUrl);
    updateEnvVariable(envLines, 'NODE_ENV', 'production');
  } else {
    updateEnvVariable(envLines, 'DEVELOPMENT_SUBGRAPH_URL', subgraphUrl);
    updateEnvVariable(envLines, 'NODE_ENV', 'development');
    }

    const newEnvContent = envLines.join('\n');
    fs.writeFileSync(serverEnvPath, newEnvContent);

  console.log('✅ 后端环境变量同步完成（已写入 .env.defaults）!');
    console.log(`   文件: ${serverEnvPath}`);
    console.log(`   URL: ${subgraphUrl}`);
}

async function syncFrontendEnv(frontendEnvPath, subgraphUrl, isProduction) {
  console.log('📁 同步前端环境变量...');
  
  // 读取现有的 apps/web/.env 文件
  let frontendEnvContent = '';
  if (fs.existsSync(frontendEnvPath)) {
    frontendEnvContent = fs.readFileSync(frontendEnvPath, 'utf8');
    console.log('📁 找到现有的 apps/web/.env 文件');
  } else {
    console.log('📁 创建新的 apps/web/.env 文件');
  }

  // 更新或添加环境变量
  const envLines = frontendEnvContent.split('\n');
  
  // 更新 REACT_APP_AWS_API_ENDPOINT（前端 client.ts 使用的变量）
  updateEnvVariable(envLines, 'REACT_APP_AWS_API_ENDPOINT', subgraphUrl);
  
  // 根据环境设置不同的变量（保持兼容性）
  if (isProduction) {
    updateEnvVariable(envLines, 'REACT_APP_PRODUCTION_SUBGRAPH_URL', subgraphUrl);
    updateEnvVariable(envLines, 'REACT_APP_NODE_ENV', 'production');
    // 生产环境也设置 AWS API 端点
    updateEnvVariable(envLines, 'REACT_APP_AWS_API_ENDPOINT', subgraphUrl);
  } else {
    updateEnvVariable(envLines, 'REACT_APP_DEVELOPMENT_SUBGRAPH_URL', subgraphUrl);
    updateEnvVariable(envLines, 'REACT_APP_NODE_ENV', 'development');
    // 开发环境也设置 AWS API 端点
    updateEnvVariable(envLines, 'REACT_APP_AWS_API_ENDPOINT', subgraphUrl);
  }

  // 写入 apps/web/.env 文件
  const newEnvContent = envLines.join('\n');
  fs.writeFileSync(frontendEnvPath, newEnvContent);

  console.log('✅ 前端环境变量同步完成!');
  console.log(`   文件: ${frontendEnvPath}`);
  console.log(`   URL: ${subgraphUrl}`);
}

function updateEnvVariable(envLines, key, value) {
  let found = false;

  for (let i = 0; i < envLines.length; i++) {
    if (envLines[i].startsWith(`${key}=`)) {
      envLines[i] = `${key}=${value}`;
      found = true;
      console.log(`🔄 更新现有的 ${key}`);
      break;
    }
  }

  if (!found) {
    envLines.push(`${key}=${value}`);
    console.log(`➕ 添加新的 ${key}`);
  }
}

// 如果直接运行此脚本
if (import.meta.url === `file://${process.argv[1]}`) {
  syncSubgraphEnv().catch(console.error);
}

export { syncSubgraphEnv };
