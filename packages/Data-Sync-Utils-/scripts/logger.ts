// logger.ts - 增强型生产环境日志记录系统
import chalk from 'chalk';
import fs from 'fs';
import path from 'path';
import { format } from 'util';

// 日志级别
export enum LogLevel {
  ERROR = 'error',
  WARN = 'warn',
  INFO = 'info',
  SUCCESS = 'success',
  DEBUG = 'debug'
}

// 日志配置
interface LogConfig {
  logToFile: boolean;
  logToConsole: boolean;
  logFilePath: string;
  logLevel: LogLevel;
  colorized: boolean;
  includeTimestamp: boolean;
  sanitizePrivateKeys: boolean;
  rotateOnSize: number; // 单位MB
  maxFiles: number;
  structuredJson: boolean; // 是否使用JSON格式输出（便于ELK等日志系统处理）
}

// 默认配置
const DEFAULT_CONFIG: LogConfig = {
  logToFile: true,
  logToConsole: true,
  logFilePath: path.join(process.cwd(), 'logs', 'app.log'),
  logLevel: process.env.NODE_ENV === 'production' ? LogLevel.INFO : LogLevel.DEBUG,
  colorized: process.env.NODE_ENV !== 'production',
  includeTimestamp: true,
  sanitizePrivateKeys: true,
  rotateOnSize: 10, // 10MB
  maxFiles: 5,
  structuredJson: process.env.NODE_ENV === 'production' // 生产环境下默认使用结构化日志
};

export class Logger {
  private config: LogConfig;
  private readonly levelPriority: Record<LogLevel, number> = {
    [LogLevel.ERROR]: 0,
    [LogLevel.WARN]: 1,
    [LogLevel.INFO]: 2,
    [LogLevel.SUCCESS]: 2,
    [LogLevel.DEBUG]: 3
  };

  constructor(config: Partial<LogConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.ensureLogDirectory();
  }

  private ensureLogDirectory(): void {
    if (this.config.logToFile) {
      const logDir = path.dirname(this.config.logFilePath);
      if (!fs.existsSync(logDir)) {
        try {
          fs.mkdirSync(logDir, { recursive: true });
        } catch (err) {
          console.error(`无法创建日志目录: ${logDir}`, err);
          // 禁用文件日志
          this.config.logToFile = false;
        }
      }
    }
  }

  private rotateLogIfNeeded(): void {
    if (!this.config.logToFile) return;

    try {
      if (fs.existsSync(this.config.logFilePath)) {
        const stats = fs.statSync(this.config.logFilePath);
        const fileSizeMB = stats.size / (1024 * 1024);
        
        if (fileSizeMB >= this.config.rotateOnSize) {
          // 滚动日志文件
          for (let i = this.config.maxFiles - 1; i > 0; i--) {
            const oldPath = `${this.config.logFilePath}.${i}`;
            const newPath = `${this.config.logFilePath}.${i + 1}`;
            
            if (fs.existsSync(oldPath)) {
              try {
                fs.renameSync(oldPath, newPath);
              } catch (err) {
                console.error(`无法滚动日志文件: ${oldPath} -> ${newPath}`, err);
              }
            }
          }
          
          // 移动当前日志文件
          try {
            fs.renameSync(this.config.logFilePath, `${this.config.logFilePath}.1`);
          } catch (err) {
            console.error(`无法滚动日志文件: ${this.config.logFilePath} -> ${this.config.logFilePath}.1`, err);
          }
        }
      }
    } catch (err) {
      console.error('日志文件滚动失败', err);
    }
  }

  private sanitizeMessage(message: string): string {
    if (!this.config.sanitizePrivateKeys) return message;
    
    // 匹配私钥格式（64个十六进制字符，可能带有0x前缀）
    const privateKeyRegex = /(?:0x)?([a-fA-F0-9]{64})/g;
    return message.replace(privateKeyRegex, (match) => {
      const prefix = match.startsWith('0x') ? '0x' : '';
      return `${prefix}${'*'.repeat(8)}...${match.slice(-4)}`;
    });
  }

  public log(message: string, level: LogLevel = LogLevel.INFO, ...args: unknown[]): void {
    // 检查日志级别
    if (this.levelPriority[level] > this.levelPriority[this.config.logLevel]) {
      return;
    }

    // 格式化消息
    let formattedMessage = args.length > 0 ? format(message, ...(args as never[])) : message;
    formattedMessage = this.sanitizeMessage(formattedMessage);
    
    // 添加时间戳
    const timestamp = new Date().toISOString();
    
    // 结构化日志（适用于ELK等日志系统）
    if (this.config.structuredJson && this.config.logToFile) {
      const logObject = {
        timestamp,
        level: level.toUpperCase(),
        message: formattedMessage,
        network: process.env.HARDHAT_NETWORK || 'unknown',
        environment: process.env.NODE_ENV || 'development',
        // 添加可能的其他上下文
        context: {
          pid: process.pid,
          hostname: require('os').hostname()
        }
      };
      
      this.rotateLogIfNeeded();
      try {
        fs.appendFileSync(this.config.logFilePath, JSON.stringify(logObject) + '\n');
      } catch (err) {
        console.error(`无法写入日志文件: ${this.config.logFilePath}`, err);
      }
    } 
    // 普通文本日志
    else if (this.config.logToFile) {
      const logEntry = this.config.includeTimestamp 
        ? `[${timestamp}] [${level.toUpperCase()}] ${formattedMessage}`
        : `[${level.toUpperCase()}] ${formattedMessage}`;
        
      this.rotateLogIfNeeded();
      try {
        fs.appendFileSync(this.config.logFilePath, logEntry + '\n');
      } catch (err) {
        console.error(`无法写入日志文件: ${this.config.logFilePath}`, err);
      }
    }

    // 日志到控制台
    if (this.config.logToConsole) {
      const logEntry = this.config.includeTimestamp 
        ? `[${timestamp}] [${level.toUpperCase()}] ${formattedMessage}`
        : `[${level.toUpperCase()}] ${formattedMessage}`;
        
      const colorize = this.config.colorized ? this.getColorFunction(level) : (s: string) => s;
      console.log(colorize(logEntry));
    }
  }

  public error(message: string, ...args: unknown[]): void {
    this.log(message, LogLevel.ERROR, ...args);
  }

  public warn(message: string, ...args: unknown[]): void {
    this.log(message, LogLevel.WARN, ...args);
  }

  public info(message: string, ...args: unknown[]): void {
    this.log(message, LogLevel.INFO, ...args);
  }

  public success(message: string, ...args: unknown[]): void {
    this.log(message, LogLevel.SUCCESS, ...args);
  }

  public debug(message: string, ...args: unknown[]): void {
    this.log(message, LogLevel.DEBUG, ...args);
  }

  private getColorFunction(level: LogLevel): (s: string) => string {
    switch (level) {
    case LogLevel.ERROR:
      return chalk.red;
    case LogLevel.WARN:
      return chalk.yellow;
    case LogLevel.SUCCESS:
      return chalk.green;
    case LogLevel.DEBUG:
      return chalk.blue;
    case LogLevel.INFO:
    default:
      return chalk.white;
    }
  }
}

// 创建默认实例
export const logger = new Logger({
  structuredJson: process.env.STRUCTURED_LOGS === 'true' || process.env.NODE_ENV === 'production'
});

// 导出实用函数，便于直接使用
export const error = logger.error.bind(logger);
export const warn = logger.warn.bind(logger);
export const info = logger.info.bind(logger);
export const success = logger.success.bind(logger);
export const debug = logger.debug.bind(logger);