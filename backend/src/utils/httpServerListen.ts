import type { Server } from 'http'

import { freeStaleNodeListeningPort } from './freeListeningPort.js'
import { getLogger } from './logger.js'

export type HttpListenErrorHandlerOptions = {
  port: number
  host: string
  /** 日志前缀，如 backend、quote-stub */
  serviceLabel?: string
}

export type ListenHttpServerOptions = HttpListenErrorHandlerOptions & {
  /** Dev default: free stale node on port before bind. Production: never unless BACKEND_AUTO_FREE_PORT=true */
  freeStaleNodeBeforeListen?: boolean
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
          'Dev: BACKEND_AUTO_FREE_PORT=true (default in development) frees stale node listeners before bind.',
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

/**
 * Prepare port (optional stale-node cleanup) then listen. Resolves when the server is accepting connections.
 */
export async function listenHttpServer(
  server: Server,
  options: ListenHttpServerOptions,
): Promise<void> {
  const { port, host, serviceLabel = 'HTTP', freeStaleNodeBeforeListen = true } = options

  if (freeStaleNodeBeforeListen) {
    await freeStaleNodeListeningPort(port)
  }

  attachHttpListenErrorHandler(server, { port, host, serviceLabel })

  await new Promise<void>((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      reject(err)
    }
    server.once('error', onError)
    server.listen(port, host, () => {
      server.off('error', onError)
      resolve()
    })
  })
}

/** Close HTTP server and active connections (Node 18+). */
export async function closeHttpServerGracefully(server: Server): Promise<void> {
  const closeAll =
    'closeAllConnections' in server &&
    typeof (server as Server & { closeAllConnections?: () => void }).closeAllConnections === 'function'
  if (closeAll) {
    (server as Server & { closeAllConnections: () => void }).closeAllConnections()
  }
  await new Promise<void>((resolve, reject) => {
    server.close((err) => {
      if (err) {
        reject(err)
        return
      }
      resolve()
    })
  })
}
