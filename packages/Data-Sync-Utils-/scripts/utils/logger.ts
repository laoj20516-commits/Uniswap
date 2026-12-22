import chalk from 'chalk';
import fs from 'fs';
import path from 'path';

export class Logger {
  private readonly logPath: string;
  private readonly nodeName: string;
  
  constructor(nodeName: string, logsDir: string = path.join(__dirname, '../../logs')) {
    this.nodeName = nodeName;
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }
    
    const timestamp = new Date().toISOString().replace(/:/g, '-');
    this.logPath = path.join(logsDir, `upgrade-${nodeName}-${timestamp}.log`);
    
    // 写入日志头
    const header = [
      `=== ${nodeName} 升级日志 ===`,
      `开始时间: ${new Date().toLocaleString()}`,
      '========================\n'
    ].join('\n');
    
    fs.writeFileSync(this.logPath, header);
  }

  info(message: string): void {
    const timestamp = new Date().toISOString();
    const entry = `[${timestamp}] [INFO] [${this.nodeName}] ${message}`;
    console.log(chalk.blue('ℹ'), message);
    fs.appendFileSync(this.logPath, entry + '\n');
  }

  success(message: string): void {
    const timestamp = new Date().toISOString();
    const entry = `[${timestamp}] [SUCCESS] [${this.nodeName}] ${message}`;
    console.log(chalk.green('✓'), message);
    fs.appendFileSync(this.logPath, entry + '\n');
  }

  warn(message: string): void {
    const timestamp = new Date().toISOString();
    const entry = `[${timestamp}] [WARN] [${this.nodeName}] ${message}`;
    console.log(chalk.yellow('⚠'), message);
    fs.appendFileSync(this.logPath, entry + '\n');
  }

  error(message: string, error?: unknown): void {
    const timestamp = new Date().toISOString();
    let entry = `[${timestamp}] [ERROR] [${this.nodeName}] ${message}`;
    if (error) {
      const errorDetails = error instanceof Error ? error.message : String(error);
      entry += `\n错误详情: ${errorDetails}`;
      if (error instanceof Error && error.stack) {
        entry += `\n${error.stack}`;
      }
    }
    console.error(chalk.red('✖'), message);
    fs.appendFileSync(this.logPath, entry + '\n');
  }

  debug(message: string): void {
    if (process.env.DEBUG === 'true') {
      const timestamp = new Date().toISOString();
      const entry = `[${timestamp}] [DEBUG] [${this.nodeName}] ${message}`;
      console.debug(chalk.gray('🔍'), message);
      fs.appendFileSync(this.logPath, entry + '\n');
    }
  }

  summary(results: { success: number; failed: number; skipped: number }): void {
    const summaryLines = [
      '\n=== 升级总结 ===',
      `成功: ${results.success}`,
      `失败: ${results.failed}`,
      `跳过: ${results.skipped}`,
      '================\n'
    ];
    
    const summary = summaryLines.join('\n');
    console.log(summary);
    fs.appendFileSync(this.logPath, summary);
  }
} 