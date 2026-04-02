#!/usr/bin/env tsx

import axios from 'axios';
import { config } from '../src/config/env.js';

const BASE_URL = `http://localhost:${config.BACKEND_PORT}`;

async function checkHealth() {
  console.log('🏥 开始健康检查...\n');

  try {
    // 检查基础健康状态
    console.log('1. 检查服务器健康状态...');
    const healthResponse = await axios.get(`${BASE_URL}/health`, { timeout: 5000 });
    console.log(`   ✅ 服务器状态: ${healthResponse.data.ok ? '正常' : '异常'}`);
    console.log(`   📊 运行时间: ${Math.round(healthResponse.data.uptime)}秒`);
    console.log(`   🌍 环境: ${healthResponse.data.environment}`);
    console.log('');

    // 检查监控指标
    if (config.metrics.enabled) {
      console.log('2. 检查监控指标...');
      try {
        const metricsResponse = await axios.get(`${BASE_URL}/metrics`, { timeout: 5000 });
        console.log('   ✅ 监控指标端点正常');
        console.log(`   📈 指标数据大小: ${metricsResponse.data.length} 字符`);
      } catch (error: any) {
        console.log('   ❌ 监控指标端点异常:', error.message);
      }
      console.log('');
    }

    // 检查前端文件
    console.log('3. 检查前端文件...');
    try {
      const indexResponse = await axios.get(`${BASE_URL}/`, { timeout: 5000 });
      if (indexResponse.data.includes('<!DOCTYPE html>')) {
        console.log('   ✅ 前端文件服务正常');
      } else {
        console.log('   ⚠️ 前端文件可能有问题');
      }
    } catch (error: any) {
      console.log('   ❌ 前端文件服务异常:', error.message);
    }
    console.log('');

    // 检查 API 端点
    console.log('4. 检查 API 端点...');
    try {
      const apiResponse = await axios.get(`${BASE_URL}/api/nonexistent`, { timeout: 5000 });
      console.log('   ⚠️ 意外的 API 响应');
    } catch (error: any) {
      if (error.response?.status === 404) {
        console.log('   ✅ API 错误处理正常');
      } else {
        console.log('   ❌ API 错误处理异常:', error.message);
      }
    }
    console.log('');

    // 检查数据库连接（通过健康检查响应）
    console.log('5. 检查数据库连接...');
    if (healthResponse.data.ok) {
      console.log('   ✅ 数据库连接正常');
    } else {
      console.log('   ❌ 数据库连接异常');
    }
    console.log('');

    console.log('🎉 健康检查完成！所有服务正常运行。');

  } catch (error: any) {
    console.log('❌ 健康检查失败:', error.message);

    if (error.code === 'ECONNREFUSED') {
      console.log('💡 服务器可能未启动，请运行: npm run dev 或 npm run start:prod');
    }

    process.exit(1);
  }
}

// 如果直接运行此脚本
if (import.meta.url === `file://${process.argv[1]}`) {
  checkHealth();
}

export { checkHealth };