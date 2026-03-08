#!/usr/bin/env node

/**
 * 下载 GraphQL Schema
 * 支持通过环境变量或配置文件自定义 API 端点
 * 优先级：
 * 1. 环境变量 GRAPHQL_SCHEMA_URL / GRAPHQL_SCHEMA_ORIGIN
 * 2. 配置文件中的 REACT_APP_UNISWAP_BASE_API_URL / DOMAIN
 * 3. 默认的 Uniswap API
 */

import { execSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { join, dirname } from 'path';

/**
 * 从 .env 文件读取环境变量
 */
function readEnvFile(filePath) {
  if (!existsSync(filePath)) {
    return {};
  }

  const content = readFileSync(filePath, 'utf-8');
  const env = {};

  content.split('\n').forEach(line => {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const match = trimmed.match(/^([^=]+)=(.*)$/);
      if (match) {
        const key = match[1].trim();
        const value = match[2].trim().replace(/^["']|["']$/g, ''); // 移除引号
        env[key] = value;
      }
    }
  });

  return env;
}

/**
 * 获取 GraphQL API URL
 * 优先级：环境变量 > 配置文件 > 默认值
 */
function getGraphQLUrl() {
  // 1. 优先使用环境变量
  if (process.env.GRAPHQL_SCHEMA_URL) {
    return process.env.GRAPHQL_SCHEMA_URL;
  }

  // 2. 从配置文件读取
  const rootDir = join(__dirname, '../../..');
  const envFiles = [
    join(rootDir, '.env'),
    join(rootDir, '.env.defaults'),
    join(__dirname, '../.env'),
  ];

  for (const envFile of envFiles) {
    const env = readEnvFile(envFile);
    if (env.REACT_APP_UNISWAP_BASE_API_URL) {
      const baseUrl = env.REACT_APP_UNISWAP_BASE_API_URL.replace(/\/$/, ''); // 移除尾部斜杠
      return `${baseUrl}/v1/graphql`;
    }
    if (env.GRAPHQL_SCHEMA_URL) {
      return env.GRAPHQL_SCHEMA_URL;
    }
  }

  // 3. 默认值
  return 'https://api.uniswap.org/v1/graphql';
}

/**
 * 获取 Origin 头
 * 优先级：环境变量 > 配置文件 > 默认值
 */
function getOrigin() {
  // 1. 优先使用环境变量
  if (process.env.GRAPHQL_SCHEMA_ORIGIN) {
    return process.env.GRAPHQL_SCHEMA_ORIGIN;
  }

  // 2. 从配置文件读取
  const rootDir = join(__dirname, '../../..');
  const envFiles = [
    join(rootDir, '.env'),
    join(rootDir, '.env.defaults'),
    join(__dirname, '../.env'),
  ];

  for (const envFile of envFiles) {
    const env = readEnvFile(envFile);
    if (env.DOMAIN) {
      return `https://${env.DOMAIN}`;
    }
    if (env.REACT_APP_DOMAIN) {
      return `https://${env.REACT_APP_DOMAIN}`;
    }
    if (env.GRAPHQL_SCHEMA_ORIGIN) {
      return env.GRAPHQL_SCHEMA_ORIGIN;
    }
  }

  // 3. 默认值
  return 'https://app.uniswap.org';
}

const graphqlUrl = getGraphQLUrl();
const origin = getOrigin();
const outputPath = join(__dirname, '../src/data/graphql/uniswap-data-api/schema.graphql');

console.log(`📥 正在从 ${graphqlUrl} 下载 GraphQL schema...`);

try {
  // 确保输出目录存在
  const outputDir = dirname(outputPath);
  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true });
  }

  // 使用 get-graphql-schema 下载 schema
  const command = `get-graphql-schema "${graphqlUrl}" -h Origin=${origin} > "${outputPath}"`;
  execSync(command, { stdio: 'inherit' });

  console.log(`✅ GraphQL schema 已保存到: ${outputPath}`);
} catch (error) {
  console.error('❌ 下载 GraphQL schema 失败:', error.message);
  process.exit(1);
}

