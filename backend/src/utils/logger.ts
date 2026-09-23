import os from 'node:os';
import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import {
  installBrokenPipeStreamGuards,
  isBrokenPipeError,
} from 'utilities/src/environment/brokenPipeGuard.js';
import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime.js';
import { isPlaywrightE2eRuntime, resolvePlaywrightRunDiaryBackendLogPath } from 'utilities/src/e2e/runDiaryPath.js';
import { recordE2eBackendIssue } from 'utilities/src/e2e/recordBackendIssue.js';
import { resolvePlaywrightDiaryLogLevel } from './resolvePlaywrightDiaryLogLevel.js';

installBrokenPipeStreamGuards();
import type { Config } from '../config/env.js';
import {
  getRegisteredAppConfig,
  registerAppConfig as registerAppConfigInRegistry,
} from './loggerConfigRegistry.js';
import { elapsedMonotonicMs, getCurrentTimestamp, getMonotonicMs } from '../services/time-helpers/index.js';
import { trimmedNonEmptyOrUndefined } from 'utilities/src/primitives/string.js';

/** @deprecated Prefer importing from `loggerConfigRegistry.js`; kept for backward-compatible re-exports. */
export function registerAppConfig(config: Config): void {
  registerAppConfigInRegistry(config);
}

/** 惰性读取；正常启动路径应已通过 `registerAppConfig` 注入。 */
function getConfig(): Config {
  let config = getRegisteredAppConfig();
  if (!config) {
    // 测试或非常规 import 顺序：加载 env 会触发 registerAppConfig。
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('../config/env.js');
    } catch {
      /* env 加载失败时仍抛下方明确错误 */
    }
    config = getRegisteredAppConfig();
  }
  if (!config) {
    throw new Error(
      'Backend logger: config not registered. Import config/env.js (or call registerAppConfig) before getLogger().',
    );
  }
  return config;
}

// ---------------------------------------------------------------------------
// Bootstrap logger — 仅 `process.env` + winston；供 env 校验 / 启动摘要（config 导出前可用）
// ---------------------------------------------------------------------------

let bootstrapLoggerInstance: winston.Logger | null = null;

function resolveBootstrapLevel(): string {
  const raw = (process.env.LOG_LEVEL || 'info').toLowerCase().trim();
  if (['error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly'].includes(raw)) {
    return raw;
  }
  return 'info';
}

function isBootstrapQuietStartup(): boolean {
  return (
    process.env.BACKEND_CLI_QUIET_STARTUP === '1' ||
    process.env.BACKEND_CLI_QUIET_STARTUP === 'true'
  );
}

/** Winston format: skip EPIPE / broken-pipe noise in exception/rejection file handlers. */
function winstonFormatSkipBrokenPipe(): winston.Logform.Format {
  return winston.format((info) => {
    if (isBrokenPipeError(info.error)) {
      return false;
    }
    if (
      typeof info.message === 'string' &&
      (info.message.includes('EPIPE') || info.message.includes('broken pipe'))
    ) {
      return false;
    }
    return info;
  })();
}

/** Console-only logger；不读 `config/env`。应用业务日志请用 `getLogger()`。 */
export function getBootstrapLogger(): winston.Logger {
  if (!bootstrapLoggerInstance) {
    const isTestEnv = isUnitTestRuntime();
    const quiet = isBootstrapQuietStartup();
    const isDev = process.env.NODE_ENV === 'development';
    const playwrightDiaryLogPath = resolvePlaywrightRunDiaryBackendLogPath();
    const transports: winston.transport[] = [];
    if (playwrightDiaryLogPath) {
      transports.push(
        new winston.transports.File({
          filename: playwrightDiaryLogPath,
          level: isTestEnv || quiet ? 'silent' : resolveBootstrapLevel(),
          format: winston.format.combine(
            winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
            winston.format.printf((info) => {
              const { level, message, timestamp, service: _svc, ...meta } = info as Record<string, unknown>;
              const tail =
                Object.keys(meta).length > 0
                  ? ` ${JSON.stringify(meta, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))}`
                  : '';
              return `${timestamp} ${level}: ${String(message)}${tail}`;
            }),
          ),
        }),
      );
    } else {
      transports.push(
        new winston.transports.Console({
          stderrLevels: ['error', 'warn'],
          level: isTestEnv || quiet ? 'silent' : resolveBootstrapLevel(),
          format: isDev
            ? winston.format.combine(
                winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
                winston.format.printf((info) => {
                  const { level, message, timestamp, service: _svc, ...meta } = info as Record<string, unknown>;
                  const tail =
                    Object.keys(meta).length > 0
                      ? ` ${JSON.stringify(meta, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))}`
                      : '';
                  return `${timestamp} ${level}: ${String(message)}${tail}`;
                }),
              )
            : winston.format.combine(winston.format.timestamp(), winston.format.json()),
        }),
      );
    }
    bootstrapLoggerInstance = winston.createLogger({
      level: isTestEnv || quiet ? 'silent' : resolveBootstrapLevel(),
      defaultMeta: { service: 'uniswap-backend-bootstrap' },
      transports,
    });
  }
  return bootstrapLoggerInstance;
}

/** 优先 `HOSTNAME` 环境变量（K8s/Docker 常用）；未设置时用本机名，避免 Windows 下一直是 unknown */
function resolvedLogHostname(): string {
  const fromEnv = trimmedNonEmptyOrUndefined(process.env.HOSTNAME);
  if (fromEnv) {
    return fromEnv;
  }
  try {
    const h = os.hostname();
    return (trimmedNonEmptyOrUndefined(h) || 'unknown') as string;
  } catch {
    return 'unknown' as string;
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

const INBOUND_REQUEST_ID_MAX_LEN = 128
const INBOUND_REQUEST_ID_RE = /^[A-Za-z0-9._:-]+$/

/**
 * Normalize inbound request/correlation IDs from headers or variables.
 * Rejects arrays-as-objects, empty values, oversized strings, and unsafe characters.
 */
export function normalizeInboundRequestId(raw: unknown): string | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  if (
    !trimmed ||
    trimmed.length > INBOUND_REQUEST_ID_MAX_LEN ||
    !INBOUND_REQUEST_ID_RE.test(trimmed)
  ) {
    return undefined
  }
  return trimmed
}

/**
 * Dev-console ID fragment that stays unique under concurrency.
 * Never uses the leading `req_<timestamp>` prefix (all collide within the same ms epoch).
 */
export function formatIdForDevLog(id: unknown, maxLen = 12): string {
  const s = String(id ?? '')
  if (!s) {
    return 'unknown'
  }
  // Legacy: prefix_timestamp_random
  const legacy = /^[A-Za-z0-9]+_(\d{10,})_([A-Za-z0-9]+)$/.exec(s)
  if (legacy) {
    return legacy[2].slice(0, maxLen)
  }
  // Current: prefix_random_timestamp
  const current = /^[A-Za-z0-9]+_([A-Za-z0-9]+)_(\d{10,})$/.exec(s)
  if (current) {
    return current[1].slice(0, maxLen)
  }
  return s.length <= maxLen ? s : s.slice(-maxLen)
}

/**
 * Parse a non-negative decimal string (`123`, `123.4`) without nested-quantifier regex
 * (avoids `security/detect-unsafe-regex` / ReDoS false positives on `\d+(?:\.\d+)?`).
 */
function parseNonNegativeDecimalString(s: string): number | undefined {
  if (!s) {
    return undefined
  }
  let sawDigit = false
  let sawDot = false
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c >= 48 && c <= 57) {
      sawDigit = true
      continue
    }
    if (c === 46 && !sawDot) {
      sawDot = true
      continue
    }
    return undefined
  }
  if (!sawDigit) {
    return undefined
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : undefined
}

/**
 * Format a duration for the console exactly once as `<n>ms`.
 * Rejects pre-suffixed / non-numeric values that would produce `6429msms` / `mms`.
 */
export function formatDurationMsForDevLog(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `${Math.round(value)}ms`
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    let numericPart = trimmed
    if (trimmed.length >= 2 && trimmed.toLowerCase().endsWith('ms')) {
      numericPart = trimmed.slice(0, -2).trimEnd()
    }
    const n = parseNonNegativeDecimalString(numericPart)
    if (n !== undefined) {
      return `${Math.round(n)}ms`
    }
  }
  return undefined
}

const DEFAULT_SLOW_HTTP_WARNING_THRESHOLD_MS = 5000

/**
 * Coerce config/env threshold to a finite number so Slow Request comparisons never
 * use string lexicographic ordering or NaN (which would make the warn message lie).
 */
export function resolveSlowHttpWarningThresholdMs(
  raw: unknown = getConfig().logging.slowHttpWarningThresholdMs,
): number {
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (Number.isFinite(n) && n >= 200 && n <= 120_000) {
    return Math.round(n)
  }
  return DEFAULT_SLOW_HTTP_WARNING_THRESHOLD_MS
}

/**
 * Slow-request warn text. Avoid `Nms > Mms` next to winston `colorize({ all: true })` /
 * terminal ANSI stripping — that pair was observed to prepend a digit (`5480` → `55480`,
 * `5000` → `55000`) while meta `durationMs` stayed correct.
 * Dev console must not colorize the level label before the message: stripping ANSI can also
 * duplicate path segments (`/api/trading/v1/quote` → `/api/trading/vv1/quote`).
 */
export function formatSlowRequestDetectedMessage(params: {
  method: string
  url: string
  rpcSuffix?: string
  durationMs: number
  thresholdMs: number
}): string {
  const durationMs = Math.round(Number(params.durationMs))
  const thresholdMs = Math.round(Number(params.thresholdMs))
  const rpcSuffix = params.rpcSuffix ?? ''
  return `Slow Request Detected: ${params.method} ${params.url}${rpcSuffix} (durationMs=${durationMs}, thresholdMs=${thresholdMs})`
}

function pickFlatStringId(flat: Record<string, unknown>, key: string): string {
  const value = flat[key]
  return typeof value === 'string' && value.length > 0 ? value : 'unknown'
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

function buildUnifiedFormat(): winston.Logform.Format {
  return winston.format.combine(
    winston.format.timestamp({
      format: 'YYYY-MM-DD HH:mm:ss.SSS'
    }),
    winston.format.errors({ stack: true }),
    winston.format.metadata({
      fillExcept: ['message', 'level', 'timestamp', 'service', 'environment', 'version']
    }),
    winston.format.printf(({ timestamp, level, message, service, environment, version, metadata, ...meta }: any) => {
      const config = getConfig();
      // `format.metadata()` moves business fields into `metadata` — flatten for top-level IDs too.
      const flatMeta = flattenWinstonPrintfMeta(metadata, meta);
      const logEntry = {
        timestamp,
        level: level.toUpperCase(),
        service: service || 'uniswap-backend',
        environment: environment || config.NODE_ENV,
        version: version || '1.0.0',
        message,
        hostname: LOG_HOSTNAME,
        pid: process.pid,
        correlation_id: pickFlatStringId(flatMeta, 'correlationId'),
        user_id:
          typeof flatMeta.userId === 'string' && flatMeta.userId.length > 0
            ? flatMeta.userId
            : 'anonymous',
        session_id: pickFlatStringId(flatMeta, 'sessionId'),
        request_id: pickFlatStringId(flatMeta, 'requestId'),
        trace_id: pickFlatStringId(flatMeta, 'traceId'),
        span_id: pickFlatStringId(flatMeta, 'spanId'),
        metadata: {
          ...(metadata || {}),
          ...(meta || {})
        }
      };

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

        const levelLabel = level.toUpperCase()
        let log = `${timestamp} ${emoji[level] || '📝'} [${levelLabel}]: ${message}`;

        const importantMeta = [];
        if (flatMeta.correlationId) {
          importantMeta.push(`CID:${formatIdForDevLog(flatMeta.correlationId)}`);
        }
        if (flatMeta.requestId) {
          importantMeta.push(`RID:${formatIdForDevLog(flatMeta.requestId)}`);
        }
        const durationLabel =
          formatDurationMsForDevLog(flatMeta.durationMs) ??
          formatDurationMsForDevLog(flatMeta.duration)
        if (durationLabel) {
          importantMeta.push(durationLabel);
        }
        if (flatMeta.statusCode != null) {importantMeta.push(`HTTP:${flatMeta.statusCode}`);}
        if (flatMeta.method != null && flatMeta.url != null) {
          importantMeta.push(`${flatMeta.method} ${flatMeta.url}`);
        }

        if (importantMeta.length > 0) {
          log += ` [${importantMeta.join('|')}]`;
        }

        if (message.includes('localDataService') || message.includes('topV2Pairs') || message.includes('topV3Pools') || message.includes('topV4Pools')) {
          const debugMeta: string[] = [];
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

      return JSON.stringify(logEntry);
    })
  );
}

type WinstonLoggerWithHandlers = winston.Logger & {
  exceptionHandlers?: winston.transport[]
  rejectionHandlers?: winston.transport[]
}

function closeSingleWinstonLogger(log: WinstonLoggerWithHandlers): void {
  const list = [
    ...log.transports,
    ...(log.exceptionHandlers ?? []),
    ...(log.rejectionHandlers ?? []),
  ];
  for (const transport of list) {
    try {
      const t = transport as winston.transport & { close?: () => void; end?: (cb?: () => void) => void };
      if (typeof t.close === 'function') {
        t.close();
      } else if (typeof t.end === 'function') {
        t.end();
      }
    } catch {
      /* ignore per-transport */
    }
  }
  log.clear();
  log.close();
}

let appWinstonLogger: winston.Logger | undefined;
let wrappedLoggerCache: BackendLogger | undefined;

export type BackendLogger = Pick<
  winston.Logger,
  'debug' | 'info' | 'warn' | 'error' | 'http' | 'verbose' | 'silly' | 'child' | 'add' | 'levels' | 'level' | 'defaultMeta' | 'transports'
>;

function createAppWinstonLogger(): winston.Logger {
  const config = getConfig();
  const isTestEnv = isUnitTestRuntime();
  const unifiedFormat = buildUnifiedFormat();
  const playwrightDiaryLogPath = resolvePlaywrightRunDiaryBackendLogPath();
  const usePlaywrightDiaryFile = playwrightDiaryLogPath != null && !isTestEnv;
  const playwrightDiaryLogLevel = usePlaywrightDiaryFile
    ? resolvePlaywrightDiaryLogLevel(config.logging?.level)
    : config.logging?.level || 'info';

  const transports: winston.transport[] = [];
  if (config.IS_DEVELOPMENT || isTestEnv) {
    if (usePlaywrightDiaryFile) {
      // Playwright E2E: file transport into `.tmp/playwright/.../logs/backend.log` (production DailyRotate parity).
      // Avoid Console→piped webServer stdio EPIPE on Windows; Playwright wrapper keeps mirrorOutput:false intentionally.
      // Level `http` includes requestLogger per-request lines (log.http is more verbose than info in LOG_LEVELS).
      transports.push(
        new winston.transports.File({
          filename: playwrightDiaryLogPath,
          format: unifiedFormat,
          level: playwrightDiaryLogLevel,
        }),
      );
    } else {
      transports.push(
        new winston.transports.Console({
          format: unifiedFormat,
          level: isTestEnv ? 'silent' : 'debug'
        })
      );
    }
  }

  const log = winston.createLogger({
    levels: LOG_LEVELS,
    level: usePlaywrightDiaryFile ? playwrightDiaryLogLevel : config.logging?.level || 'info',
    // Do not exit on logged unhandledRejection — late Promise.race timers previously
    // tore down the Playwright backend (ECONNREFUSED :4000) via Winston exitOnError.
    exitOnError: false,
    defaultMeta: {
      service: 'uniswap-backend',
      environment: config.NODE_ENV,
      version: process.env.npm_package_version || '1.0.0',
      hostname: LOG_HOSTNAME,
      pid: process.pid
    },
    transports,
    ...(isTestEnv
      ? {}
      : {
          exceptionHandlers: [
            new winston.transports.File({
              filename: 'logs/exceptions.log',
              format: winston.format.combine(
                winstonFormatSkipBrokenPipe(),
                winston.format.json(),
              ),
            })
          ],
          rejectionHandlers: [
            new winston.transports.File({
              filename: 'logs/rejections.log',
              format: winston.format.combine(
                winstonFormatSkipBrokenPipe(),
                winston.format.json(),
              ),
            })
          ]
        })
  });

  if (config.IS_PRODUCTION && !isTestEnv) {
    log.add(new DailyRotateFile({
      filename: 'logs/error-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      level: 'error',
      maxSize: '20m',
      maxFiles: '14d',
      format: winston.format.json(),
      zippedArchive: true
    }));

    log.add(new DailyRotateFile({
      filename: 'logs/combined-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxSize: '20m',
      maxFiles: '30d',
      format: winston.format.json(),
      zippedArchive: true
    }));

    log.add(new DailyRotateFile({
      filename: 'logs/access-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      level: 'http',
      maxSize: '20m',
      maxFiles: '30d',
      format: winston.format.json(),
      zippedArchive: true
    }));

    log.add(new DailyRotateFile({
      filename: 'logs/performance-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      level: 'verbose',
      maxSize: '20m',
      maxFiles: '7d',
      format: winston.format.json(),
      zippedArchive: true
    }));

    log.add(new DailyRotateFile({
      filename: 'logs/audit-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      level: 'info',
      maxSize: '20m',
      maxFiles: '90d',
      format: winston.format.json(),
      zippedArchive: true
    }));
  }

  return log;
}

function getAppWinstonLogger(): winston.Logger {
  if (!appWinstonLogger) {
    appWinstonLogger = createAppWinstonLogger();
  }
  return appWinstonLogger;
}

/**
 * 关闭 winston transport / 句柄，供 Jest globalTeardown 使用，减少 open handle、避免依赖 --forceExit。
 */
export function closeWinstonTransports(): void {
  try {
    if (appWinstonLogger) {
      closeSingleWinstonLogger(appWinstonLogger as WinstonLoggerWithHandlers);
      appWinstonLogger = undefined;
      wrappedLoggerCache = undefined;
    }
    if (bootstrapLoggerInstance) {
      closeSingleWinstonLogger(bootstrapLoggerInstance as WinstonLoggerWithHandlers);
      bootstrapLoggerInstance = null;
    }
  } catch {
    /* ignore */
  }
}

// 企业级请求日志中间件
/** 503 on health probes while explore/startup gates warm — expected, not a server fault. */
export function isIntentionalHttpReadinessProbe503(req: { path?: string; originalUrl?: string; url?: string }, statusCode: number): boolean {
  if (statusCode !== 503) {
    return false
  }
  const raw = String(req.path || req.originalUrl || req.url || '').split('?')[0]
  return (
    raw === '/health' ||
    raw === '/healthz' ||
    raw === '/health/explore' ||
    raw === '/health/startup' ||
    raw.endsWith('/health') ||
    raw.endsWith('/healthz') ||
    raw.endsWith('/health/explore') ||
    raw.endsWith('/health/startup')
  )
}

/**
 * Sparse local `/web/token-logos/*` mirror: missing files are expected and clients fall back
 * to image-proxy / upstream assets. Do not diary-WARN these 404s as HTTP client errors.
 */
export function isExpectedSparseWebTokenLogo404(
  req: { path?: string; originalUrl?: string; url?: string },
  statusCode: number,
): boolean {
  if (statusCode !== 404) {
    return false
  }
  const raw = String(req.path || req.originalUrl || req.url || '').split('?')[0]
  return (
    raw.startsWith('/web/token-logos/') ||
    raw.startsWith('/token-logos/') ||
    raw.includes('/web/token-logos/')
  )
}

export const requestLogger = (req: any, res: any, next: any) => {
  const log = getAppWinstonLogger();
  // Monotonic elapsed time — NTP/TIME_OFFSET must not inflate Slow Request Detected.
  const startMark = getMonotonicMs();
  const requestId =
    normalizeInboundRequestId(req.headers['x-request-id']) || generateRequestId();
  const correlationId =
    normalizeInboundRequestId(req.headers['x-correlation-id']) || requestId;
  const userId = req.user?.id || req.headers['x-user-id'] || 'anonymous';
  const sessionId = req.session?.id || req.headers['x-session-id'] || 'unknown';

  // Capture before Express mutates `req.url` while traversing mounted routers.
  const method = req.method;
  const originalUrl = req.originalUrl || req.url;
  const pathAtStart = req.path;
  const baseUrlAtStart = req.baseUrl;

  // Propagate IDs so GraphQL / downstream handlers reuse the same transport ID.
  req.headers['x-request-id'] = requestId;
  req.headers['x-correlation-id'] = correlationId;
  req.requestId = requestId;
  req.correlationId = correlationId;

  res.setHeader('X-Request-ID', requestId);
  res.setHeader('X-Correlation-ID', correlationId);

  log.http('HTTP Request Started', {
    correlationId,
    requestId,
    userId,
    sessionId,
    method,
    url: originalUrl,
    originalUrl,
    path: pathAtStart,
    baseUrl: baseUrlAtStart,
    userAgent: req.get('User-Agent'),
    ip: req.ip || req.connection.remoteAddress,
    contentLength: req.get('Content-Length'),
    referer: req.get('Referer')
  });

  res.once('finish', () => {
    const duration = Math.round(elapsedMonotonicMs(startMark));
    const logData = {
      correlationId,
      requestId,
      userId,
      sessionId,
      method,
      url: originalUrl,
      originalUrl,
      path: pathAtStart,
      statusCode: res.statusCode,
      duration,
      durationMs: duration,
      // Explicit name: middleware start → response `finish` (not Morgan time-to-headers).
      responseFinishDurationMs: duration,
      userAgent: req.get('User-Agent'),
      ip: req.ip || req.connection.remoteAddress,
      contentLength: res.get('Content-Length'),
      referer: req.get('Referer')
    };

    if (isIntentionalHttpReadinessProbe503(req, res.statusCode)) {
      log.http('HTTP Readiness Probe', logData);
    } else if (isExpectedSparseWebTokenLogo404(req, res.statusCode)) {
      log.http('HTTP Sparse Token Logo Miss', logData);
    } else if (res.statusCode >= 500) {
      log.error('HTTP Server Error', logData);
    } else if (res.statusCode >= 400) {
      log.warn('HTTP Client Error', logData);
    } else if (res.statusCode >= 300) {
      log.info('HTTP Redirect', logData);
    } else {
      log.http('HTTP Request Completed', logData);
    }

    const slowMs = resolveSlowHttpWarningThresholdMs()
    const isSlow = duration > slowMs;

    if (isPlaywrightE2eRuntime()) {
      if (
        isIntentionalHttpReadinessProbe503(req, res.statusCode) ||
        isExpectedSparseWebTokenLogo404(req, res.statusCode)
      ) {
        // Expected readiness / sparse mirror miss — do not pollute diary issues.
      } else if (res.statusCode >= 400) {
        recordE2eBackendIssue({
          severity: res.statusCode >= 500 ? 'error' : 'warn',
          code: `HTTP_${res.statusCode}`,
          message: `${method} ${originalUrl} → ${res.statusCode}`,
          requestId,
          correlationId,
          method,
          url: originalUrl,
          statusCode: res.statusCode,
        });
      } else if (isSlow) {
        recordE2eBackendIssue({
          severity: 'warn',
          code: 'HTTP_SLOW',
          message: `${method} ${originalUrl} → ${res.statusCode} (${duration}ms)`,
          requestId,
          correlationId,
          method,
          url: originalUrl,
          statusCode: res.statusCode,
          context: {
            durationMs: duration,
            responseFinishDurationMs: duration,
            thresholdMs: slowMs,
            ...(typeof req.e2eJsonRpcMethod === 'string' && req.e2eJsonRpcMethod
              ? { rpcMethod: req.e2eJsonRpcMethod }
              : {}),
          },
        });
      }
    }

    if (isSlow) {
      const rpcMethod =
        typeof req.e2eJsonRpcMethod === 'string' && req.e2eJsonRpcMethod.length > 0
          ? req.e2eJsonRpcMethod
          : '';
      const rpcSuffix = rpcMethod ? ` rpcMethod=${rpcMethod}` : '';
      log.warn(
        formatSlowRequestDetectedMessage({
          method,
          url: originalUrl,
          rpcSuffix,
          durationMs: duration,
          thresholdMs: slowMs,
        }),
        {
          ...logData,
          // Avoid doubling "ms" if a formatter later stringifies duration from meta.
          duration,
          durationMs: duration,
          responseFinishDurationMs: duration,
          performance: 'slow',
          thresholdMs: slowMs,
          ...(rpcMethod ? { rpcMethod } : {}),
        },
      );
    }
  });

  next();
};

export const startupLogger = () => {
  const config = getConfig();
  const uptime = process.uptime();
  const memory = process.memoryUsage();

  getAppWinstonLogger().info('🚀 Server Starting Up', {
    nodeEnv: config.NODE_ENV,
    port: config.BACKEND_PORT,
    version: process.env.npm_package_version || '1.0.0',
    uptime: `${uptime.toFixed(2)}s`,
    memory: `${Math.round(memory.heapUsed / 1024 / 1024)}MB`,
    platform: process.platform,
    nodeVersion: process.version
  });
};

export const shutdownLogger = (signal: string) => {
  const uptime = process.uptime();
  const memory = process.memoryUsage();

  getAppWinstonLogger().info('🛑 Server Shutting Down', {
    signal,
    uptime: `${uptime.toFixed(2)}s`,
    memory: `${Math.round(memory.heapUsed / 1024 / 1024)}MB`
  });
};

export const performanceLogger = (operation: string, duration: number, metadata?: any) => {
  const log = getAppWinstonLogger();
  const logData = {
    operation,
    duration: `${duration}ms`,
    durationMs: duration,
    ...metadata
  };

  if (duration > 1000) {
    log.warn('Performance Issue Detected', logData);
  } else if (duration > 500) {
    log.info('Performance Warning', logData);
  } else {
    log.verbose('Performance OK', logData);
  }
};

export const auditLogger = (action: string, userId: string, resource: string, metadata?: any) => {
  getAppWinstonLogger().info('Audit Log', {
    action,
    userId,
    resource,
    ip: metadata?.ip || 'unknown',
    userAgent: metadata?.userAgent || 'unknown',
    ...metadata
  });
};

export const securityLogger = (event: string, severity: 'low' | 'medium' | 'high' | 'critical', metadata?: any) => {
  const log = getAppWinstonLogger();
  const logData = {
    event,
    severity,
    ...metadata
  };

  switch (severity) {
    case 'critical':
      log.error('Security Critical Event', logData);
      break;
    case 'high':
      log.error('Security High Event', logData);
      break;
    case 'medium':
      log.warn('Security Medium Event', logData);
      break;
    case 'low':
      log.info('Security Low Event', logData);
      break;
  }
};

export const businessLogger = (event: string, category: string, metadata?: any) => {
  getAppWinstonLogger().info('Business Event', {
    event,
    category,
    ...metadata
  });
};

function generateRequestId(): string {
  // Random segment before timestamp so truncated/dev displays stay unique under concurrency.
  return `req_${Math.random().toString(36).substr(2, 9)}_${getCurrentTimestamp()}`;
}

const devWarnDedupCache = new Map<string, number>();
const DEV_WARN_ONCE_WINDOW_MS = 1500;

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
  const config = getConfig();
  const log = getAppWinstonLogger();
  const combinedMessage = `${namespace}.${method}: ${message}`;
  if (!(config.IS_DEVELOPMENT && omitDebugInDevelopment)) {
    log.debug(combinedMessage, meta ?? {});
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
    log.warn(combinedMessage, meta ?? {});
  }
  const prefix = stderrPrefix ?? `[${namespace}][${method}]`;
  const stderrLine = metaText ? `${prefix} ${message} ${metaText}` : `${prefix} ${message}`;
  process.stderr.write(`${stderrLine}\n`);
}

function wrapLogMethod(level: 'debug' | 'info' | 'warn' | 'error' | 'http' | 'verbose' | 'silly') {
  return (...args: any[]) => {
    const log = getAppWinstonLogger() as any;
    if (args.length >= 4 && typeof args[0] === 'string' && typeof args[1] === 'string' && typeof args[2] === 'string') {
      const [namespace, method, message, meta] = args;
      return log[level](`${namespace}.${method}: ${message}`, meta ?? {});
    }
    return log[level](...args);
  };
}

function buildWrappedLogger(): BackendLogger {
  const log = getAppWinstonLogger();
  return {
    debug: wrapLogMethod('debug').bind(null),
    info: wrapLogMethod('info').bind(null),
    warn: wrapLogMethod('warn').bind(null),
    error: wrapLogMethod('error').bind(null),
    http: wrapLogMethod('http').bind(null),
    verbose: wrapLogMethod('verbose').bind(null),
    silly: wrapLogMethod('silly').bind(null),
    child: log.child?.bind(log),
    add: log.add?.bind(log),
    levels: log.levels,
    level: log.level,
    defaultMeta: log.defaultMeta,
    transports: log.transports,
  };
}

/**
 * 与 monorepo 前端 `getLogger()` 命名对齐：返回 Winston 业务门面（含 namespace.method 折叠）。
 * 测试环境由 `utilities/src/environment/unitTestRuntime` 与 `closeWinstonTransports` 控制 transport。
 */
export function getLogger(): BackendLogger {
  if (!wrappedLoggerCache) {
    wrappedLoggerCache = buildWrappedLogger();
  }
  return wrappedLoggerCache;
}

export const logInfo = (message: string, meta?: unknown) => getLogger().info(message, meta);
export const logWarn = (message: string, meta?: unknown) => getLogger().warn(message, meta);
export const logError = (message: string, meta?: unknown) => getLogger().error(message, meta);
export const logDebug = (message: string, meta?: unknown) => getLogger().debug(message, meta);
export const logHttp = (message: string, meta?: unknown) => getLogger().http(message, meta);
export const logVerbose = (message: string, meta?: unknown) => getLogger().verbose(message, meta);

/** @deprecated Prefer `getLogger()` for new code. */
export function getRawLogger(): winston.Logger {
  return getAppWinstonLogger();
}

const defaultLoggerFacade = new Proxy({} as BackendLogger, {
  get(_target, prop: string | symbol) {
    const current = getLogger() as Record<string | symbol, unknown>;
    const value = current[prop];
    return typeof value === 'function' ? value.bind(current) : value;
  },
});

export default defaultLoggerFacade;
/** @deprecated Prefer `getLogger()`; lazy proxy to the app Winston instance. */
export { getRawLogger as rawLogger, defaultLoggerFacade as logger };
