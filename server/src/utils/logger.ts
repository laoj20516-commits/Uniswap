import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import { config } from '../config/env.js';

// 企业级日志级别定义
const LOG_LEVELS = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  verbose: 4,
  debug: 5,
  silly: 6
};

// 企业级日志颜色
const LOG_COLORS = {
  error: 'red',
  warn: 'yellow',
  info: 'green',
  http: 'magenta',
  verbose: 'cyan',
  debug: 'blue',
  silly: 'grey'
};

winston.addColors(LOG_COLORS);

// 统一的日志格式 - 开发和生产环境保持一致
const unifiedFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss.SSS'
  }),
  winston.format.errors({ stack: true }),
  winston.format.metadata({
    fillExcept: ['message', 'level', 'timestamp', 'service', 'environment', 'version']
  }),
  winston.format.printf(({ timestamp, level, message, service, environment, version, metadata, ...meta }: any) => {
    // 统一的日志结构
    const logEntry = {
      timestamp,
      level: level.toUpperCase(),
      service: service || 'uniswap-server',
      environment: environment || config.NODE_ENV,
      version: version || '1.0.0',
      message,
      // 企业级标准字段
      hostname: process.env.HOSTNAME || 'unknown',
      pid: process.pid,
      correlation_id: meta.correlationId || 'unknown',
      user_id: meta.userId || 'anonymous',
      session_id: meta.sessionId || 'unknown',
      request_id: meta.requestId || 'unknown',
      trace_id: meta.traceId || 'unknown',
      span_id: meta.spanId || 'unknown',
      // 合并其他元数据
      metadata: {
        ...(metadata || {}),
        ...(meta || {})
      }
    };

    // 开发环境：彩色控制台输出
    if (config.IS_DEVELOPMENT) {
      const emoji: Record<string, string> = {
        error: '❌',
        warn: '⚠️',
        info: 'ℹ️',
        http: '🌐',
        verbose: '🔍',
        debug: '🐛',
        silly: '🤪'
      };
      
      let log = `${timestamp} ${emoji[level] || '📝'} [${level.toUpperCase()}]: ${message}`;
      
      // 添加关键元数据
      const importantMeta = [];
      if (meta.correlationId) importantMeta.push(`CID:${meta.correlationId.slice(0, 8)}`);
      if (meta.requestId) importantMeta.push(`RID:${meta.requestId.slice(0, 8)}`);
      if (meta.duration) importantMeta.push(`${meta.duration}ms`);
      if (meta.statusCode) importantMeta.push(`HTTP:${meta.statusCode}`);
      
      if (importantMeta.length > 0) {
        log += ` [${importantMeta.join('|')}]`;
      }
      
      return log;
    }
    
    // 生产环境：JSON格式
    return JSON.stringify(logEntry);
  })
);

// 创建企业级 logger 实例
const transports = [];
if (config.IS_DEVELOPMENT) {
  transports.push(
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize({ all: true }),
        unifiedFormat
      ),
      level: 'debug'
    })
  );
}

const logger = winston.createLogger({
  levels: LOG_LEVELS,
  level: config.logging?.level || 'info',
  format: unifiedFormat,
  defaultMeta: {
    service: 'uniswap-server',
    environment: config.NODE_ENV,
    version: process.env.npm_package_version || '1.0.0',
    hostname: process.env.HOSTNAME || 'unknown',
    pid: process.pid
  },
  transports,
  // 企业级异常处理
  exceptionHandlers: [
    new winston.transports.File({
      filename: 'logs/exceptions.log',
      format: winston.format.json()
    })
  ],
  rejectionHandlers: [
    new winston.transports.File({
      filename: 'logs/rejections.log',
      format: winston.format.json()
    })
  ]
});

// 生产环境企业级文件日志配置
if (config.IS_PRODUCTION) {
  // 错误日志 - 按日期轮转
  logger.add(new DailyRotateFile({
    filename: 'logs/error-%DATE%.log',
    datePattern: 'YYYY-MM-DD',
    level: 'error',
    maxSize: '20m',
    maxFiles: '14d',
    format: winston.format.json(),
    zippedArchive: true
  }));

  // 综合日志 - 按日期轮转
  logger.add(new DailyRotateFile({
    filename: 'logs/combined-%DATE%.log',
    datePattern: 'YYYY-MM-DD',
    maxSize: '20m',
    maxFiles: '30d',
    format: winston.format.json(),
    zippedArchive: true
  }));

  // 访问日志 - 按日期轮转
  logger.add(new DailyRotateFile({
    filename: 'logs/access-%DATE%.log',
    datePattern: 'YYYY-MM-DD',
    level: 'http',
    maxSize: '20m',
    maxFiles: '30d',
    format: winston.format.json(),
    zippedArchive: true
  }));

  // 性能日志 - 按日期轮转
  logger.add(new DailyRotateFile({
    filename: 'logs/performance-%DATE%.log',
    datePattern: 'YYYY-MM-DD',
    level: 'verbose',
    maxSize: '20m',
    maxFiles: '7d',
    format: winston.format.json(),
    zippedArchive: true
  }));

  // 审计日志 - 按日期轮转
  logger.add(new DailyRotateFile({
    filename: 'logs/audit-%DATE%.log',
    datePattern: 'YYYY-MM-DD',
    level: 'info',
    maxSize: '20m',
    maxFiles: '90d',
    format: winston.format.json(),
    zippedArchive: true
  }));
}

// 企业级请求日志中间件
export const requestLogger = (req: any, res: any, next: any) => {
  const start = Date.now();
  const requestId = req.headers['x-request-id'] || generateRequestId();
  const correlationId = req.headers['x-correlation-id'] || requestId;
  const userId = req.user?.id || req.headers['x-user-id'] || 'anonymous';
  const sessionId = req.session?.id || req.headers['x-session-id'] || 'unknown';

  // 添加请求ID到响应头
  res.setHeader('X-Request-ID', requestId);
  res.setHeader('X-Correlation-ID', correlationId);

  // 记录请求开始
  logger.http('HTTP Request Started', {
    correlationId,
    requestId,
    userId,
    sessionId,
    method: req.method,
    url: req.url,
    userAgent: req.get('User-Agent'),
    ip: req.ip || req.connection.remoteAddress,
    contentLength: req.get('Content-Length'),
    referer: req.get('Referer')
  });

  res.on('finish', () => {
    const duration = Date.now() - start;
    const logData = {
      correlationId,
      requestId,
      userId,
      sessionId,
      method: req.method,
      url: req.url,
      statusCode: res.statusCode,
      duration: `${duration}ms`,
      durationMs: duration,
      userAgent: req.get('User-Agent'),
      ip: req.ip || req.connection.remoteAddress,
      contentLength: res.get('Content-Length'),
      referer: req.get('Referer')
    };

    // 根据状态码选择日志级别
    if (res.statusCode >= 500) {
      logger.error('HTTP Server Error', logData);
    } else if (res.statusCode >= 400) {
      logger.warn('HTTP Client Error', logData);
    } else if (res.statusCode >= 300) {
      logger.info('HTTP Redirect', logData);
    } else {
      logger.http('HTTP Request Completed', logData);
    }

    // 性能监控
    if (duration > 1000) {
      logger.warn('Slow Request Detected', {
        ...logData,
        performance: 'slow',
        threshold: '1000ms'
      });
    }
  });

  next();
};

// 企业级启动日志
export const startupLogger = () => {
  const uptime = process.uptime();
  const memory = process.memoryUsage();
  
  logger.info('🚀 Server Starting Up', {
    nodeEnv: config.NODE_ENV,
    port: config.PORT,
    version: process.env.npm_package_version || '1.0.0',
    uptime: `${uptime.toFixed(2)}s`,
    memory: `${Math.round(memory.heapUsed / 1024 / 1024)}MB`,
    platform: process.platform,
    nodeVersion: process.version
  });
};

// 企业级关闭日志
export const shutdownLogger = (signal: string) => {
  const uptime = process.uptime();
  const memory = process.memoryUsage();
  
  logger.info('🛑 Server Shutting Down', {
    signal,
    uptime: `${uptime.toFixed(2)}s`,
    memory: `${Math.round(memory.heapUsed / 1024 / 1024)}MB`
  });
};

// 企业级性能监控日志
export const performanceLogger = (operation: string, duration: number, metadata?: any) => {
  const logData = {
    operation,
    duration: `${duration}ms`,
    durationMs: duration,
    ...metadata
  };

  if (duration > 1000) {
    logger.warn('Performance Issue Detected', logData);
  } else if (duration > 500) {
    logger.info('Performance Warning', logData);
  } else {
    logger.verbose('Performance OK', logData);
  }
};

// 企业级审计日志
export const auditLogger = (action: string, userId: string, resource: string, metadata?: any) => {
  logger.info('Audit Log', {
    action,
    userId,
    resource,
    ip: metadata?.ip || 'unknown',
    userAgent: metadata?.userAgent || 'unknown',
    ...metadata
  });
};

// 企业级安全日志
export const securityLogger = (event: string, severity: 'low' | 'medium' | 'high' | 'critical', metadata?: any) => {
  const logData = {
    event,
    severity,
    ...metadata
  };

  switch (severity) {
    case 'critical':
      logger.error('Security Critical Event', logData);
      break;
    case 'high':
      logger.error('Security High Event', logData);
      break;
    case 'medium':
      logger.warn('Security Medium Event', logData);
      break;
    case 'low':
      logger.info('Security Low Event', logData);
      break;
  }
};

// 企业级业务日志
export const businessLogger = (event: string, category: string, metadata?: any) => {
  logger.info('Business Event', {
    event,
    category,
    ...metadata
  });
};

// 工具函数
function generateRequestId(): string {
  return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

// 便捷方法
export const logInfo = (message: string, meta?: any) => logger.info(message, meta);
export const logWarn = (message: string, meta?: any) => logger.warn(message, meta);
export const logError = (message: string, meta?: any) => logger.error(message, meta);
export const logDebug = (message: string, meta?: any) => logger.debug(message, meta);
export const logHttp = (message: string, meta?: any) => logger.http(message, meta);
export const logVerbose = (message: string, meta?: any) => logger.verbose(message, meta);

export default logger;
export { logger };