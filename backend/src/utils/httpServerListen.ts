import type { Server } from 'http'

import { getLogger } from './logger.js'

export type HttpListenErrorHandlerOptions = {
  port: number
  host: string
  /** 日志前缀，如 backend、quote-stub */
  serviceLabel?: string
}

/**
 * 须在 server.listen(...) 之前调用。监听失败（常见 EADDRINUSE）走 error 事件，
 * 避免未挂 listener 时变成 uncaughtException；并输出可操作的排查说明。
 */
export function attachHttpListenErrorHandler(server: Server, options: HttpListenErrorHandlerOptions): void {
  const { port, host, serviceLabel = 'HTTP' } = options
  const tag = serviceLabel

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      getLogger().error(`[${tag}] Cannot bind — port already in use (${host}:${port})`, {
        code: err.code,
        port,
        host,
        message: err.message,
        howToFix: [
          'Stop the process that is already listening (often another `yarn dev` / nodemon in a different terminal).',
          `Or set BACKEND_PORT to a free port and restart.`,
          `Windows: Get-NetTCPConnection -LocalPort ${port} | Select-Object LocalPort, State, OwningProcess`,
          `Then: Stop-Process -Id <OwningProcess> -Force   (or end task in Task Manager)`,
        ],
      })
      process.exitCode = 1
      setImmediate(() => process.exit(1))
      return
    }

    if (err.code === 'EACCES') {
      getLogger().error(`[${tag}] Cannot bind — permission denied (${host}:${port})`, {
        code: err.code,
        port,
        host,
        message: err.message,
        howToFix: ['Use a port >= 1024, or run with rights to bind this port.'],
      })
      process.exitCode = 1
      setImmediate(() => process.exit(1))
      return
    }

    getLogger().error(`[${tag}] HTTP server error during listen`, {
      code: err.code,
      port,
      host,
      message: err.message,
    })
    process.exitCode = 1
    setImmediate(() => process.exit(1))
  })
}
