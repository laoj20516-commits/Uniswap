#!/usr/bin/env tsx

import { config } from '../src/config/env.js';
import logger from '../src/utils/logger.js';

console.log('🔍 验证环境配置...\n');

// 验证基础配置
console.log('📋 基础配置:');
console.log(`  NODE_ENV: ${config.NODE_ENV}`);
console.log(`  PORT: ${config.PORT}`);
console.log(`  DOMAIN: ${config.domain}`);
console.log('');

// 验证数据库配置
console.log('🗄️ 数据库配置:');
console.log(`  HOST: ${config.database.host}`);
console.log(`  PORT: ${config.database.port}`);
console.log(`  NAME: ${config.database.name}`);
console.log(`  URL: ${config.database.url ? '✅ 已配置' : '❌ 未配置'}`);
console.log('');

// 验证 Redis 配置
console.log('🔴 Redis 配置:');
console.log(`  HOST: ${config.redis.host}`);
console.log(`  PORT: ${config.redis.port}`);
console.log(`  DB: ${config.redis.db}`);
console.log(`  PASSWORD: ${config.redis.password ? '✅ 已配置' : '⚠️ 未配置'}`);
console.log('');

// 验证安全配置
console.log('🔒 安全配置:');
console.log(`  SESSION_SECRET: ${config.security.sessionSecret ? '✅ 已配置' : '❌ 未配置'}`);
console.log(`  API_KEY: ${config.security.apiKey ? '✅ 已配置' : '⚠️ 未配置'}`);
console.log(`  UNISWAP_X_API_KEY: ${config.security.uniswapXApiKey ? '✅ 已配置' : '⚠️ 未配置'}`);
console.log('');

// 验证功能配置
console.log('⚙️ 功能配置:');
console.log(`  监控: ${config.metrics.enabled ? '✅ 启用' : '❌ 禁用'}`);
console.log(`  压缩: ${config.compression.enabled ? '✅ 启用' : '❌ 禁用'}`);
console.log(`  缓存 TTL: ${config.cache.ttl}秒`);
console.log(`  静态文件缓存: ${config.cache.staticTtl}秒`);
console.log('');

// 验证限流配置
console.log('🚦 限流配置:');
console.log(`  窗口时间: ${config.rateLimit.windowMs / 1000}秒`);
console.log(`  最大请求数: ${config.rateLimit.maxRequests}`);
console.log('');

// 生产环境特殊检查
if (config.IS_PRODUCTION) {
  console.log('🚀 生产环境检查:');

  if (config.security.sessionSecret === 'dev-secret') {
    console.log('  ❌ SESSION_SECRET 不能使用默认值');
    process.exit(1);
  } else {
    console.log('  ✅ SESSION_SECRET 已正确配置');
  }

  if (!config.domain.startsWith('https://')) {
    console.log('  ⚠️ 建议使用 HTTPS 域名');
  } else {
    console.log('  ✅ 使用 HTTPS 域名');
  }

  console.log('');
}

// 开发环境特殊检查
if (config.IS_DEVELOPMENT) {
  console.log('🔧 开发环境检查:');
  console.log('  ✅ 开发环境配置正常');
  console.log('');
}

console.log('✅ 环境配置验证完成！');

// 如果有严重问题，退出
if (!config.database.url) {
  console.log('❌ 缺少必需的数据库配置');
  process.exit(1);
}

if (!config.security.sessionSecret) {
  console.log('❌ 缺少必需的会话密钥配置');
  process.exit(1);
}

console.log('🎉 所有配置验证通过！');
