#!/usr/bin/env node

import { registerInterFont, getFontStatus, getFontHealthCheck } from '../src/utils/fontRegistration.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class FontHealthChecker {
  constructor() {
    this.projectRoot = path.resolve(__dirname, '..');
  }

  log(message, type = 'info') {
    const timestamp = new Date().toISOString();
    const prefix = {
      info: 'ℹ️',
      success: '✅',
      warning: '⚠️',
      error: '❌',
      fix: '🔧'
    }[type] || '';
    console.log(`${prefix} [${timestamp}] ${message}`);
  }

  async checkFontFiles() {
    this.log('检查字体文件...');
    
    const fontPaths = [
      path.join(this.projectRoot, 'dist/assets/fonts/Inter-Regular.ttf'),
      path.join(this.projectRoot, 'src/assets/fonts/Inter-Regular.ttf'),
    ];

    let foundValidFont = false;
    
    for (const fontPath of fontPaths) {
      if (fs.existsSync(fontPath)) {
        const stats = fs.statSync(fontPath);
        const sizeInKB = (stats.size / 1024).toFixed(2);
        
        this.log(`字体文件: ${fontPath} (${sizeInKB} KB)`);
        
        if (stats.size > 50 * 1024 && stats.size < 2000 * 1024) {
          this.log('字体文件大小正常', 'success');
          foundValidFont = true;
        } else {
          this.log('字体文件大小异常，可能损坏', 'warning');
        }
      } else {
        this.log(`字体文件不存在: ${fontPath}`, 'warning');
      }
    }

    return foundValidFont;
  }

  async checkFontRegistration() {
    this.log('检查字体注册状态...');
    
    // 注册字体
    registerInterFont();
    
    // 获取注册状态
    const status = getFontStatus('Inter');
    const health = getFontHealthCheck();
    
    if (status) {
      this.log(`字体注册状态: ${status.registered ? '已注册' : '未注册'}`);
      this.log(`字体路径: ${status.fontPath || '无'}`);
      this.log(`使用备选字体: ${status.fallbackUsed ? '是' : '否'}`);
      
      if (status.error) {
        this.log(`错误信息: ${status.error}`, 'error');
      }
    }
    
    this.log(`健康检查状态: ${health.status}`);
    this.log(`详细信息: ${JSON.stringify(health.details, null, 2)}`);
    
    return health.status === 'healthy';
  }

  async generateReport() {
    this.log('生成字体健康检查报告...');
    
    const report = {
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
      platform: process.platform,
      nodeVersion: process.version,
      checks: {
        fontFiles: await this.checkFontFiles(),
        fontRegistration: await this.checkFontRegistration()
      }
    };
    
    const reportPath = path.join(this.projectRoot, 'font-health-report.json');
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    
    this.log(`报告已生成: ${reportPath}`, 'success');
    
    return report;
  }

  async run() {
    this.log('🚀 开始字体健康检查...');
    this.log('=' * 50);
    
    const report = await this.generateReport();
    
    this.log('=' * 50);
    this.log('📋 检查结果汇总:');
    
    if (report.checks.fontFiles && report.checks.fontRegistration) {
      this.log('🎉 所有检查都通过了！字体系统运行正常。', 'success');
    } else {
      this.log('⚠️ 发现一些问题，请查看详细报告。', 'warning');
      
      if (!report.checks.fontFiles) {
        this.log('字体文件检查失败', 'error');
      }
      
      if (!report.checks.fontRegistration) {
        this.log('字体注册检查失败', 'error');
      }
    }
    
    this.log('✅ 健康检查完成！');
  }
}

// 运行健康检查
const checker = new FontHealthChecker();
checker.run().catch(console.error); 