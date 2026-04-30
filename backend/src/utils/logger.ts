import os from 'node:os';
import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import { config } from '../config/env.js';
import { getCurrentTimestamp } from '../services/time-helpers/index.js';

/** 优先 `HOSTNAME` 环境变量（K8s/Docker 常用）；未设置时用本机名，避免 Windows 下一直是 unknown */
function resolvedLogHostname(): string {
  const fromEnv = process.env.HOSTNAME?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  try {
    const h = os.hostname();
    return h && h.length > 0 ? h : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** 进程生命周期内固定；`config`/dotenv 已先于本模块加载 */
const LOG_HOSTNAME = resolvedLogHostname();

/** 结构化 meta，供 safeStringifyMeta / logDebugWithDevWarnAndStderr 等使用 */
export type LogMeta = Record<string, unknown> | undefined;

export function safeStringifyMeta(meta: LogMeta): string {
  if (!meta || Object.keys(meta).length === 0) {return '';}
  try {
    return JSON.stringify(meta);
  } catch {
    return '[unserializable-meta]';
  }
}

/**
 * Winston printf 里 `format.metadata()` 与 `...meta` 解构组合后，业务字段有时会落在
 * `{ metadata: { hostname, pid, ... } }` 这一层；展平后再 stringify，避免控制台出现双层 metadata。
 */
function flattenWinstonPrintfMeta(
  metadata: unknown,
  meta: Record<string, unknown>
): Record<string, unknown> {
  const merged: Record<string, unknown> = {
    ...(typeof metadata === 'object' && metadata !== null && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>)
      : {}),
    ...meta,
  };
  const inner = merged.metadata;
  if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
    const { metadata: _nested, ...rest } = merged;
    return { ...(inner as Record<string, unknown>), ...rest };
  }
  return merged;
}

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
      service: service || 'uniswap-backend',
      environment: environment || config.NODE_ENV,
      version: version || '1.0.0',
      message,
      // 企业级标准字段
      hostname: LOG_HOSTNAME,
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
      if (meta.correlationId) {importantMeta.push(`CID:${meta.correlationId.slice(0, 8)}`);}
      if (meta.requestId) {importantMeta.push(`RID:${meta.requestId.slice(0, 8)}`);}
      if (meta.duration) {importantMeta.push(`${meta.duration}ms`);}
      if (meta.statusCode) {importantMeta.push(`HTTP:${meta.statusCode}`);}

      if (importantMeta.length > 0) {
        log += ` [${importantMeta.join('|')}]`;
      }

      // 对于包含重要调试信息的日志，添加元数据到日志中
      // 特别是 localDataService 和 QueryResolver 的调试信息
      // winston.format.metadata() 会将元数据收集到 metadata 对象中
      if (message.includes('localDataService') || message.includes('topV2Pairs') || message.includes('topV3Pools') || message.includes('topV4Pools')) {
        const debugMeta: string[] = [];
        // 检查 metadata 对象（winston.format.metadata() 收集的）
        const allMeta = { ...(metadata || {}), ...(meta || {}) };
        if (allMeta.totalPools !== undefined) {debugMeta.push(`totalPools:${allMeta.totalPools}`);}
        if (allMeta.filteredCount !== undefined) {debugMeta.push(`filteredCount:${allMeta.filteredCount}`);}
        if (allMeta.localPoolsForChainCount !== undefined) {debugMeta.push(`localPoolsForChainCount:${allMeta.localPoolsForChainCount}`);}
        if (allMeta.v2PairsCount !== undefined) {debugMeta.push(`v2PairsCount:${allMeta.v2PairsCount}`);}
        if (allMeta.v3PoolsCount !== undefined) {debugMeta.push(`v3PoolsCount:${allMeta.v3PoolsCount}`);}
        if (allMeta.v4PoolsCount !== undefined) {debugMeta.push(`v4PoolsCount:${allMeta.v4PoolsCount}`);}
        if (allMeta.validatedChain) {debugMeta.push(`chain:${allMeta.validatedChain}`);}
        if (allMeta.chainId) {debugMeta.push(`chainId:${allMeta.chainId}`);}
        if (allMeta.uniqueProtocolVersions) {debugMeta.push(`versions:[${Array.isArray(allMeta.uniqueProtocolVersions) ? allMeta.uniqueProtocolVersions.join(',') : allMeta.uniqueProtocolVersions}]`);}

        if (debugMeta.length > 0) {
          log += ` {${debugMeta.join(', ')}}`;
        }
      }

      // localDataBackfillOnMiss：第二参数 meta 默认不进控制台，这里拼 JSON 便于看写入目标链/地址/文件
      if (message.includes('localDataBackfillOnMiss')) {
        const flat = flattenWinstonPrintfMeta(metadata, meta);
        const forDev = Object.fromEntries(
          Object.entries(flat).filter(([key]) => key !== 'hostname' && key !== 'pid')
        );
        const metaJson = safeStringifyMeta(
          Object.keys(forDev).length > 0 ? forDev : (flat as LogMeta)
        );
        if (metaJson) {
          log += ` ${metaJson}`;
        }
      }

      return log;
    }

    // 生产环境：JSON格式
    return JSON.stringify(logEntry);
  })
);

// 测试环境不创建任何 File transport，避免依赖 fs（mkdirSync/stat 等），便于单测且不污染全局
const isTestEnv = config.NODE_ENV === 'test';

// 创建企业级 logger 实例
const transports: winston.transport[] = [];
if (config.IS_DEVELOPMENT || isTestEnv) {
  transports.push(
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize({ all: true }),
        unifiedFormat
      ),
      level: isTestEnv ? 'silent' : 'debug'
    })
  );
}

const logger = winston.createLogger({
  levels: LOG_LEVELS,
  level: config.logging?.level || 'info',
  format: unifiedFormat,
  defaultMeta: {
    service: 'uniswap-backend',
    environment: config.NODE_ENV,
    version: process.env.npm_package_version || '1.0.0',
    hostname: LOG_HOSTNAME,
    pid: process.pid
  },
  transports,
  // 企业级异常处理：仅非测试环境注册 File，避免测试时依赖 fs
  ...(isTestEnv
    ? {}
    : {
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
      })
});

/**
 * 关闭 winston transport / 句柄，供 Jest globalTeardown 使用，减少 open handle、避免依赖 --forceExit。
 */
export function closeWinstonTransports(): void {
  try {
    const list = [...logger.transports]
    for (const transport of list) {
      try {
        const t = transport as winston.transport & { close?: () => void; end?: (cb?: () => void) => void }
        if (typeof t.close === 'function') {
          t.close()
        } else if (typeof t.end === 'function') {
          t.end()
        }
      } catch {
        /* ignore per-transport */
      }
    }
    logger.clear()
    logger.close()
  } catch {
    /* ignore */
  }
}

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
  const start = getCurrentTimestamp();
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
    originalUrl: req.originalUrl,
    path: req.path,
    baseUrl: req.baseUrl,
    userAgent: req.get('User-Agent'),
    ip: req.ip || req.connection.remoteAddress,
    contentLength: req.get('Content-Length'),
    referer: req.get('Referer')
  });

  res.on('finish', () => {
    const duration = getCurrentTimestamp() - start;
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

    // 性能监控（默认 5s：GraphQL / RPC 常见 1–3s，1s 阈值易误报；可用 SLOW_HTTP_WARNING_THRESHOLD_MS 调整）
    const slowMs = config.logging.slowHttpWarningThresholdMs;
    if (duration > slowMs) {
      logger.warn('Slow Request Detected', {
        ...logData,
        performance: 'slow',
        thresholdMs: slowMs,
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
    port: config.BACKEND_PORT,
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
  return `req_${getCurrentTimestamp()}_${Math.random().toString(36).substr(2, 9)}`;
}

const devWarnDedupCache = new Map<string, number>();
const DEV_WARN_ONCE_WINDOW_MS = 1500;

/**
 * 统一开发期诊断日志：
 * - 始终保留 debug（避免丢失原有低级别埋点）
 * - development 下自动额外输出 warn + stderr 明文，便于终端快速定位问题
 */
export function logDebugWithDevWarnAndStderr(
  namespace: string,
  method: string,
  message: string,
  meta?: LogMeta,
  stderrPrefix?: string,
  devWarnOnceKey?: string,
  omitDebugInDevelopment?: boolean,
  devWarnOnceWindowMs?: number,
  useStdoutStructuredInDevelopment?: boolean
): void {
  const combinedMessage = `${namespace}.${method}: ${message}`;
  if (!(config.IS_DEVELOPMENT && omitDebugInDevelopment)) {
    logger.debug(combinedMessage, meta ?? {});
  }

  if (!config.IS_DEVELOPMENT) {return;}

  if (devWarnOnceKey) {
    const now = Date.now();
    const prev = devWarnDedupCache.get(devWarnOnceKey);
    const windowMs = Number.isFinite(devWarnOnceWindowMs) && (devWarnOnceWindowMs ?? 0) > 0
      ? Number(devWarnOnceWindowMs)
      : DEV_WARN_ONCE_WINDOW_MS;
    if (prev && now - prev < windowMs) {
      return;
    }
    devWarnDedupCache.set(devWarnOnceKey, now);
  }

  const metaText = safeStringifyMeta(meta);
  if (useStdoutStructuredInDevelopment) {
    const stdoutLine = metaText ? `${combinedMessage} ${metaText}` : combinedMessage;
    process.stdout.write(`${stdoutLine}\n`);
  } else {
    logger.warn(combinedMessage, meta ?? {});
  }
  const prefix = stderrPrefix ?? `[${namespace}][${method}]`;
  const stderrLine = metaText ? `${prefix} ${message} ${metaText}` : `${prefix} ${message}`;
  process.stderr.write(`${stderrLine}\n`);
}

/**
 * 包装 logger，使 (namespace, method, message, meta) 合并为一条 message 输出。
 * 这样 quoteService / quoteService.routeUtils / quoteService.calculations 等处的
 * logger.debug('quoteService', 'generateQuote', 'Route found', {...}) 会输出为
 * "quoteService.generateQuote: Route found"，避免控制台只显示 "]: quoteService" 并重复多行。
 */
function wrapLogMethod(level: 'debug' | 'info' | 'warn' | 'error' | 'http' | 'verbose' | 'silly') {
  return (...args: any[]) => {
    if (args.length >= 4 && typeof args[0] === 'string' && typeof args[1] === 'string' && typeof args[2] === 'string') {
      const [namespace, method, message, meta] = args;
      return (logger as any)[level](`${namespace}.${method}: ${message}`, meta ?? {});
    }
    return (logger as any)[level](...args);
  };
}

export type BackendLogger = Pick<
  typeof logger,
  'debug' | 'info' | 'warn' | 'error' | 'http' | 'verbose' | 'silly'
> & {
  child?: typeof logger.child;
  add?: typeof logger.add;
  levels?: typeof logger.levels;
  level?: typeof logger.level;
  defaultMeta?: typeof logger.defaultMeta;
  transports?: typeof logger.transports;
};

const wrappedLogger: BackendLogger = {
  debug: wrapLogMethod('debug').bind(null),
  info: wrapLogMethod('info').bind(null),
  warn: wrapLogMethod('warn').bind(null),
  error: wrapLogMethod('error').bind(null),
  http: wrapLogMethod('http').bind(null),
  verbose: wrapLogMethod('verbose').bind(null),
  silly: wrapLogMethod('silly').bind(null),
  child: logger.child?.bind(logger),
  add: logger.add?.bind(logger),
  levels: logger.levels,
  level: logger.level,
  defaultMeta: logger.defaultMeta,
  transports: logger.transports,
};

/**
 * 与 monorepo 前端 `getLogger()` 命名对齐：返回 Winston 业务门面（含 namespace.method 折叠）。
 * 测试环境由 `NODE_ENV === 'test'` 与 `closeWinstonTransports` 控制 transport，而非前端式 noop。
 */
export function getLogger(): BackendLogger {
  return wrappedLogger;
}

// 便捷方法（与业务门面一致，走 namespace.method 折叠逻辑）
export const logInfo = (message: string, meta?: any) => getLogger().info(message, meta);
export const logWarn = (message: string, meta?: any) => getLogger().warn(message, meta);
export const logError = (message: string, meta?: any) => getLogger().error(message, meta);
export const logDebug = (message: string, meta?: any) => getLogger().debug(message, meta);
export const logHttp = (message: string, meta?: any) => getLogger().http(message, meta);
export const logVerbose = (message: string, meta?: any) => getLogger().verbose(message, meta);

export default wrappedLogger;
/** @deprecated Prefer `getLogger()` for new code; same instance as the default export. */
export { logger as rawLogger, wrappedLogger as logger };
