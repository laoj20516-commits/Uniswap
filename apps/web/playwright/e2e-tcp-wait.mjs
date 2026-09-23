/**
 * Native TCP readiness wait (replaces `wait-on tcp:` in Playwright stack scripts).
 * @param {string} host
 * @param {number} port
 * @param {number} timeoutMs
 * @returns {Promise<void>}
 */
import net from 'node:net'

export function waitForTcp(host, port, timeoutMs) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs

    const tryConnect = () => {
      if (Date.now() > deadline) {
        reject(new Error(`TCP ${host}:${port} not ready within ${timeoutMs}ms`))
        return
      }

      /** @type {import('node:net').Socket | undefined} */
      let socket
      const retry = () => {
        socket?.destroy()
        setTimeout(tryConnect, 500)
      }

      socket = net.connect({ host, port }, () => {
        socket?.end()
        resolve()
      })
      socket.on('error', retry)
      socket.setTimeout(3000, retry)
    }

    tryConnect()
  })
}
