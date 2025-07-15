#!/usr/bin/env node
// scripts/sync-csp.mjs
// CSP 配置自动同步脚本
// 从前端 apps/web/public/csp.json 同步到 server/public/csp.json

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 路径配置
const sourcePath = path.resolve(__dirname, '../../apps/web/public/csp.json');
const destDir = path.resolve(__dirname, '../public');
const destPath = path.join(destDir, 'csp.json');

function log(message, type = 'info') {
  const timestamp = new Date().toISOString();
  const prefix = type === 'error' ? '❌' : type === 'warn' ? '⚠️' : '✅';
  console.log(`[${timestamp}] [sync-csp] ${prefix} ${message}`);
}

function validateCspConfig(config) {
  const requiredFields = ['defaultSrc', 'scriptSrc', 'styleSrc', 'imgSrc', 'connectSrc'];
  const missingFields = requiredFields.filter(field => !config[field]);
  
  if (missingFields.length > 0) {
    throw new Error(`CSP 配置缺少必需字段: ${missingFields.join(', ')}`);
  }
  
  return true;
}

async function syncCsp() {
  try {
    log('开始同步 CSP 配置...');
    
    // 检查源文件是否存在
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`前端 CSP 配置文件不存在: ${sourcePath}`);
    }
    
    // 读取前端 CSP 配置
    log(`读取前端配置: ${sourcePath}`);
    const frontendCspRaw = fs.readFileSync(sourcePath, 'utf-8');
    const frontendCsp = JSON.parse(frontendCspRaw);
    
    // 验证配置格式
    validateCspConfig(frontendCsp);
    log('前端 CSP 配置验证通过');
    
    // 检查目标目录是否存在
    if (!fs.existsSync(destDir)) {
      log(`创建目标目录: ${destDir}`, 'warn');
      fs.mkdirSync(destDir, { recursive: true });
    }
    
    // 检查是否需要更新
    let needsUpdate = true;
    if (fs.existsSync(destPath)) {
      const existingCspRaw = fs.readFileSync(destPath, 'utf-8');
      const existingCsp = JSON.parse(existingCspRaw);
      
      if (JSON.stringify(frontendCsp, null, 2) === JSON.stringify(existingCsp, null, 2)) {
        log('CSP 配置已是最新，无需更新');
        needsUpdate = false;
      }
    }
    
    if (needsUpdate) {
      // 写入后端配置
      fs.writeFileSync(destPath, JSON.stringify(frontendCsp, null, 2));
      log(`CSP 配置已同步到: ${destPath}`);
      
      // 显示配置摘要
      const configSummary = {
        defaultSrc: frontendCsp.defaultSrc?.length || 0,
        scriptSrc: frontendCsp.scriptSrc?.length || 0,
        styleSrc: frontendCsp.styleSrc?.length || 0,
        imgSrc: frontendCsp.imgSrc?.length || 0,
        connectSrc: frontendCsp.connectSrc?.length || 0,
        frameSrc: frontendCsp.frameSrc?.length || 0,
        workerSrc: frontendCsp.workerSrc?.length || 0
      };
      
      log(`配置摘要: ${JSON.stringify(configSummary, null, 2)}`);
    }
    
    log('CSP 同步完成');
    return true;
    
  } catch (err) {
    log(`同步失败: ${err.message}`, 'error');
    console.error(err);
    process.exit(1);
  }
}

// 如果直接运行此脚本
if (import.meta.url === `file://${process.argv[1]}`) {
  syncCsp();
}

export default syncCsp; 