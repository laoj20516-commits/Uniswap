import winston from 'winston';
import { config } from '../config/env.js';

// 自定义日志格式
const logFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss'
  }),
  winston.format.errors({ stack: true }),
  winston.format.json()
);

// 开发环境格式（更易读）
const devFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({
    format: 'HH:mm:ss'
  }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    let log = `${timestamp} [${level}]: ${message}`;
    if (Object.keys(meta).length > 0) {
      log += ` ${JSON.stringify(meta)}`;
    }
    return log;
  })
);

// 创建 logger 实例
const logger = winston.createLogger({
  level: config.logging.level,
  format: config.IS_PRODUCTION ? logFormat : devFormat,
  defaultMeta: {
    service: 'uniswap-server',
    environment: config.NODE_ENV
  },
  transports: [
    // 控制台输出
    new winston.transports.Console({
      format: config.IS_PRODUCTION ? logFormat : devFormat,
    }),
  ],
});

// 生产环境添加文件日志
if (config.IS_PRODUCTION) {
  // 错误日志文件
  logger.add(new winston.transports.File({
    filename: config.logging.file || 'logs/error.log',
    level: 'error',
    maxsize: 5242880, // 5MB
    maxFiles: 5,
  }));

  // 综合日志文件
  logger.add(new winston.transports.File({
    filename: config.logging.file || 'logs/combined.log',
    maxsize: 5242880, // 5MB
    maxFiles: 5,
  }));
}

// 开发环境不输出到文件
if (config.IS_DEVELOPMENT) {
  logger.add(new winston.transports.Console({
    format: devFormat,
  }));
}

// 创建请求日志中间件
export const requestLogger = (req: any, res: any, next: any) => {
  const start = Date.now();

  // 请求完成后的回调
  res.on('finish', () => {
    const duration = Date.now() - start;
    const logData = {
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      duration: `${duration}ms`,
      userAgent: req.get('User-Agent'),
      ip: req.ip || req.connection.remoteAddress,
    };

    if (res.statusCode >= 400) {
      logger.warn('HTTP Request', logData);
    } else {
      logger.info('HTTP Request', logData);
    }
  });

  next();
};

// 创建错误日志中间件
export const errorLogger = (err: any, req: any, res: any, next: any) => {
  logger.error('Unhandled Error', {
    error: err.message,
    stack: err.stack,
    method: req.method,
    url: req.originalUrl,
    ip: req.ip || req.connection.remoteAddress,
    userAgent: req.get('User-Agent'),
  });

  next(err);
};

// 导出 logger 实例
export default logger;

// 便捷方法
export const logInfo = (message: string, meta?: any) => logger.info(message, meta);
export const logWarn = (message: string, meta?: any) => logger.warn(message, meta);
export const logError = (message: string, meta?: any) => logger.error(message, meta);
export const logDebug = (message: string, meta?: any) => logger.debug(message, meta);