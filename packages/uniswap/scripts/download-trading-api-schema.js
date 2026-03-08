#!/usr/bin/env node

/**
 * 下载 Trading API Schema (OpenAPI JSON)
 * 支持通过环境变量或配置文件自定义 API 端点
 * 优先级：
 * 1. 环境变量 TRADING_API_SCHEMA_URL
 * 2. 配置文件中的 REACT_APP_TRADING_API_URL_OVERRIDE / TRADING_API_URL_OVERRIDE
 * 3. 默认的 Uniswap API
 */

import https from 'https';
import http from 'http';
import { existsSync, mkdirSync, createWriteStream, unlinkSync, readFileSync, copyFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { URL } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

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
 * 获取 Trading API Schema URL
 * 优先级：环境变量 > 配置文件 > 默认值
 */
function getTradingApiSchemaUrl() {
  // 1. 优先使用环境变量
  if (process.env.TRADING_API_SCHEMA_URL) {
    return process.env.TRADING_API_SCHEMA_URL;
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

    // 优先使用直接指定的 schema URL（避免 gateway 返回 409）
    if (env.TRADING_API_SCHEMA_URL) {
      return env.TRADING_API_SCHEMA_URL;
    }

    // 尝试从 override 构建 schema URL
    const tradingApiUrl = env.REACT_APP_TRADING_API_URL_OVERRIDE ||
                         env.TRADING_API_URL_OVERRIDE ||
                         env.REACT_APP_UNISWAP_BASE_API_URL;

    if (tradingApiUrl) {
      const baseUrl = tradingApiUrl.replace(/\/$/, ''); // 移除尾部斜杠
      // Trading API schema 通常在 /v2/trade/api.json
      return `${baseUrl}/v2/trade/api.json`;
    }
  }

  // 3. 默认值
  return 'https://api.uniswap.org/v2/trade/api.json';
}

const FALLBACK_URL = 'https://api.uniswap.org/v2/trade/api.json';
const tradingApiUrl = getTradingApiSchemaUrl();
const outputPath = join(__dirname, '../src/data/tradingApi/api.json');

function downloadSchema(url) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    const file = createWriteStream(outputPath);

    const request = client.get(url, (response) => {
      if (response.statusCode !== 200) {
        file.close();
        if (existsSync(outputPath)) unlinkSync(outputPath);
        reject(new Error(`HTTP ${response.statusCode}: ${response.statusMessage}`));
        return;
      }
      response.pipe(file);
      file.on('finish', () => {
        file.close();
        resolve();
      });
    });

    request.on('error', (err) => {
      file.close();
      if (existsSync(outputPath)) unlinkSync(outputPath);
      reject(err);
    });
    file.on('error', (err) => {
      if (existsSync(outputPath)) unlinkSync(outputPath);
      reject(err);
    });
  });
}

async function main() {
  const outputDir = dirname(outputPath);
  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true });
  }

  const backupPath = outputPath + '.bak';
  if (existsSync(outputPath)) {
    copyFileSync(outputPath, backupPath);
  }

  const urlsToTry = [tradingApiUrl];
  if (tradingApiUrl !== FALLBACK_URL) urlsToTry.push(FALLBACK_URL);

  for (const url of urlsToTry) {
    try {
      console.log(`📥 正在从 ${url} 下载 Trading API schema...`);
      await downloadSchema(url);
      if (existsSync(backupPath)) unlinkSync(backupPath);
      console.log(`✅ Trading API schema 已保存到: ${outputPath}`);
      return;
    } catch (err) {
      console.warn(`⚠️ 下载失败: ${err.message}`);
      if (existsSync(outputPath)) unlinkSync(outputPath);
      if (url === urlsToTry[urlsToTry.length - 1]) {
        if (existsSync(backupPath)) {
          copyFileSync(backupPath, outputPath);
          unlinkSync(backupPath);
          console.warn('⚠️ 使用已有的 api.json，postinstall 继续');
          return;
        }
        console.error('❌ 无法下载 Trading API schema 且本地无缓存');
        process.exit(1);
      }
    }
  }
}

main();

