import { isNodeProductionEnv } from 'utilities/src/environment/nodeProcessEnv'

type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const isProduction = isNodeProductionEnv()
const DEBUG_ENABLED = !isProduction

interface LogData {
  message: string
  error?: Error
  data?: unknown
}

// 格式化日志消息
function formatMessage(level: LogLevel, { message, error, data }: LogData): string {
  const timestamp = new Date().toISOString()
  let formattedMessage = `[${timestamp}] [${level.toUpperCase()}] ${message}`

  if (data) {
    // 处理 BigInt 序列化
    formattedMessage += ` ${JSON.stringify(
      data,
      (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
      2,
    )}`
  }

  if (error?.stack) {
    formattedMessage += `\n${error.stack}`
  }

  return formattedMessage
}

// 在生产环境禁用 console.debug
if (isProduction) {
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  // eslint-disable-next-line no-console
  console.debug = () => {}
}

export const logger = {
  debug(message: string, data?: unknown) {
    if (DEBUG_ENABLED) {
      logger.debug(formatMessage('debug', { message, data }))
    }
  },

  info(message: string, data?: unknown) {
    logger.debug(formatMessage('info', { message, data }))
  },

  warn(message: string, data?: unknown) {
    logger.debug(formatMessage('warn', { message, data }))
  },

  error(message: string, error?: Error, data?: unknown) {
    logger.debug(formatMessage('error', { message, error, data }))
    // 如果项目中已有错误跟踪机制，在这里调用
    if (isProduction && error && window?.onerror) {
      window.onerror(message, undefined, undefined, undefined, error)
    }
  },
}
