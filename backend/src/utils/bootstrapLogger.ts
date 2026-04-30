/**
 * Winston 实例：在 `config/env` 完成导出**之前**即可安全使用。
 *
 * `logger.ts` 顶层依赖 `import { config } from '../config/env.js'`，故 `env.ts` 不能静态导入 `getLogger()`，
 * 否则形成 env → logger → env 循环。本模块仅依赖 `process.env` 与 `winston`，供 env 校验失败、
 * integrator 警告、开发/生产启动摘要等路径使用；应用其余代码仍应使用 `getLogger()`。
 */
import winston from 'winston'

let bootstrapLoggerInstance: winston.Logger | null = null

function resolveBootstrapLevel(): string {
  const raw = (process.env.LOG_LEVEL || 'info').toLowerCase().trim()
  if (['error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly'].includes(raw)) {
    return raw
  }
  return 'info'
}

/**
 * @returns 单例 Winston logger（Console；不读 `config/env`）
 */
export function getBootstrapLogger(): winston.Logger {
  if (!bootstrapLoggerInstance) {
    const isDev = process.env.NODE_ENV === 'development'
    bootstrapLoggerInstance = winston.createLogger({
      level: resolveBootstrapLevel(),
      defaultMeta: { service: 'uniswap-backend-bootstrap' },
      transports: [
        new winston.transports.Console({
          stderrLevels: ['error', 'warn'],
          format: isDev
            ? winston.format.combine(
                winston.format.colorize({ all: true }),
                winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
                winston.format.printf((info) => {
                  const { level, message, timestamp, service: _svc, ...meta } = info as Record<string, unknown>
                  const tail =
                    Object.keys(meta).length > 0
                      ? ` ${JSON.stringify(meta, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))}`
                      : ''
                  return `${timestamp} ${level}: ${String(message)}${tail}`
                }),
              )
            : winston.format.combine(winston.format.timestamp(), winston.format.json()),
        }),
      ],
    })
  }
  return bootstrapLoggerInstance
}
