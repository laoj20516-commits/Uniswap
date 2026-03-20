#!/usr/bin/env node

/**
 * GraphQL 配置同步脚本
 * 用于同步前端和后端的 GraphQL 配置，支持开发和生产环境
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 配置映射
const CONFIG_MAPPING = {
  // 后端环境变量
  BACKEND: {
    UNISWAP_V3_SUBGRAPH_URL: 'AWS_API_ENDPOINT', // 统一使用 AWS_API_ENDPOINT
    PRODUCTION_SUBGRAPH_URL: 'PRODUCTION_SUBGRAPH_URL',
    DEVELOPMENT_SUBGRAPH_URL: 'DEVELOPMENT_SUBGRAPH_URL',
    THEGRAPH_API_KEY: 'THEGRAPH_API_KEY',
  },
  // 前端环境变量
  FRONTEND: {
    UNISWAP_V3_SUBGRAPH_URL: 'REACT_APP_AWS_API_ENDPOINT', // 修正为前端 client.ts 使用的变量
    PRODUCTION_SUBGRAPH_URL: 'REACT_APP_PRODUCTION_SUBGRAPH_URL',
    DEVELOPMENT_SUBGRAPH_URL: 'REACT_APP_DEVELOPMENT_SUBGRAPH_URL',
    THEGRAPH_API_KEY: 'REACT_APP_THEGRAPH_API_KEY',
  },
};

// 默认配置
// 注意：使用 nginx 代理地址以支持 CORS（包含 Datadog 自定义请求头）
const DEFAULT_CONFIG = {
  development: {
    subgraphUrl: 'http://localhost/subgraphs/name/uniswap/uniswap-v3', // 通过 nginx 代理，支持 CORS
    apiKey: '',
  },
  production: {
    subgraphUrl: 'http://localhost/subgraphs/name/uniswap/uniswap-v3', // 通过 nginx 代理，支持 CORS
    apiKey: '',
  },
};

function syncGraphQLConfig() {
  console.log('🔄 同步 GraphQL 配置...\n');

  try {
    const environment = process.env.NODE_ENV || 'development';
    const isProduction = environment === 'production';

    console.log(`🌍 当前环境: ${environment}`);

    // 获取配置
    const config = getConfig(environment);

    // 同步后端配置
    syncBackendConfig(config, isProduction);

    // 同步前端配置
    syncFrontendConfig(config, isProduction);

    console.log('✅ GraphQL 配置同步完成!');
    return true;

  } catch (error) {
    console.error('❌ 同步失败:', error.message);
    return false;
  }
}

/**
 * 从 .env.defaults 文件中读取环境变量值
 */
function getEnvValueFromDefaults(key) {
  const defaultsPath = path.resolve(__dirname, '../../.env.defaults');
  if (!fs.existsSync(defaultsPath)) {
    return undefined;
  }

  const content = fs.readFileSync(defaultsPath, 'utf-8');
  const match = content.match(new RegExp(`^${key}=(.*)$`, 'm'));
  return match ? match[1].trim() : undefined;
}

function getConfig(environment) {
  // 优先从 .env.defaults 读取配置，实现统一管理
  const defaultsSubgraphUrl = getEnvValueFromDefaults('REACT_APP_AWS_API_ENDPOINT') ||
                              getEnvValueFromDefaults('AWS_API_ENDPOINT');
  const defaultsApiKey = getEnvValueFromDefaults('THEGRAPH_API_KEY') ||
                        getEnvValueFromDefaults('REACT_APP_THEGRAPH_API_KEY');

  // 从环境变量或 .env.defaults 或默认配置获取
  const defaultConfig = DEFAULT_CONFIG[environment] || DEFAULT_CONFIG.development;

  return {
    subgraphUrl: process.env.SUBGRAPH_URL ||
                 defaultsSubgraphUrl ||
                 defaultConfig.subgraphUrl,
    apiKey: process.env.THEGRAPH_API_KEY ||
            defaultsApiKey ||
            defaultConfig.apiKey,
  };
}

function syncBackendConfig(config, isProduction) {
  console.log('📁 同步后端 GraphQL 配置到 .env.defaults...');

  const serverEnvPath = path.join(__dirname, '../../.env.defaults');

  // 读取现有的 .env.defaults（repo 根目录，后端统一只从此文件获取）
  let serverEnvContent = '';
  if (fs.existsSync(serverEnvPath)) {
    serverEnvContent = fs.readFileSync(serverEnvPath, 'utf8');
    console.log('📁 找到现有的 .env.defaults 文件');
  } else {
    console.log('📁 创建新的 .env.defaults 文件');
  }

  // 更新或添加环境变量
  const envLines = serverEnvContent.split('\n');

  // 更新主要配置
  updateEnvVariable(envLines, CONFIG_MAPPING.BACKEND.UNISWAP_V3_SUBGRAPH_URL, config.subgraphUrl);

  if (config.apiKey) {
    updateEnvVariable(envLines, CONFIG_MAPPING.BACKEND.THEGRAPH_API_KEY, config.apiKey);
  }

  // 根据环境设置不同的变量
  if (isProduction) {
    updateEnvVariable(envLines, CONFIG_MAPPING.BACKEND.PRODUCTION_SUBGRAPH_URL, config.subgraphUrl);
    updateEnvVariable(envLines, 'NODE_ENV', 'production');
  } else {
    updateEnvVariable(envLines, CONFIG_MAPPING.BACKEND.DEVELOPMENT_SUBGRAPH_URL, config.subgraphUrl);
    updateEnvVariable(envLines, 'NODE_ENV', 'development');
  }

  // 写入 .env.defaults（repo 根目录）
  const newEnvContent = envLines.join('\n');
  fs.writeFileSync(serverEnvPath, newEnvContent);

  console.log('✅ 后端配置同步完成（已写入 .env.defaults）!');
  console.log(`   文件: ${serverEnvPath}`);
  console.log(`   URL: ${config.subgraphUrl}`);
}

function syncFrontendConfig(config, isProduction) {
  console.log('📁 同步前端 GraphQL 配置...');

  const frontendEnvPath = path.join(__dirname, '../../apps/web/.env');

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

  // 更新主要配置（前端 client.ts 使用的变量）
  updateEnvVariable(envLines, CONFIG_MAPPING.FRONTEND.UNISWAP_V3_SUBGRAPH_URL, config.subgraphUrl);

  if (config.apiKey) {
    updateEnvVariable(envLines, CONFIG_MAPPING.FRONTEND.THEGRAPH_API_KEY, config.apiKey);
  }

  // 根据环境设置不同的变量
  if (isProduction) {
    updateEnvVariable(envLines, CONFIG_MAPPING.FRONTEND.PRODUCTION_SUBGRAPH_URL, config.subgraphUrl);
    updateEnvVariable(envLines, 'REACT_APP_NODE_ENV', 'production');
  } else {
    updateEnvVariable(envLines, CONFIG_MAPPING.FRONTEND.DEVELOPMENT_SUBGRAPH_URL, config.subgraphUrl);
    updateEnvVariable(envLines, 'REACT_APP_NODE_ENV', 'development');
  }

  // 写入 apps/web/.env 文件
  const newEnvContent = envLines.join('\n');
  fs.writeFileSync(frontendEnvPath, newEnvContent);

  console.log('✅ 前端配置同步完成!');
  console.log(`   文件: ${frontendEnvPath}`);
  console.log(`   URL: ${config.subgraphUrl}`);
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
  syncGraphQLConfig();
}

export { syncGraphQLConfig };
