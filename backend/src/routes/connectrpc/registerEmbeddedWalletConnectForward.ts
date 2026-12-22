/**
 * EmbeddedWallet ConnectRPC：在 `registerConnectRpcEndpoints` 内于 /v2 泛型代理之前注册。
 *
 * index.ts 须永久保留：
 *   import { registerEmbeddedWalletConnectForwardRoutes } from './registerEmbeddedWalletConnectForward.js'
 *   registerEmbeddedWalletConnectForwardRoutes(app)
 */
import type { Application, Request, Response } from 'express'
import {
  applyEmbeddedWalletForwardResponse,
  EMBEDDED_WALLET_UNARY_METHODS,
  forwardEmbeddedWalletUnary,
} from '../../services/embeddedWalletConnectProxyService.js'
import { getLogger } from '../../utils/logger.js'
import {
  type EmbeddedWalletMethodName,
  validateEmbeddedWalletForwardRequest,
} from './validateEmbeddedWalletForward.js'

/**
 * @route GET/POST/OPTIONS /v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/:methodName
 */
export function registerEmbeddedWalletConnectForwardRoutes(app: Application): void {
  app.all(
    '/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/:methodName',
    async (req: Request, res: Response) => {
      const methodName = req.params.methodName ?? ''
      if (!EMBEDDED_WALLET_UNARY_METHODS.has(methodName)) {
        return res.status(400).json({
          code: 'INVALID_ARGUMENT',
          message: `Unknown EmbeddedWallet Unary method: ${methodName}`,
        })
      }
      const parsed = validateEmbeddedWalletForwardRequest(req, methodName as EmbeddedWalletMethodName)
      if (!parsed.success) {
        return res.status(400).json({
          code: 'INVALID_ARGUMENT',
          message: parsed.error,
        })
      }
      try {
        const forward = await forwardEmbeddedWalletUnary(req, methodName)
        applyEmbeddedWalletForwardResponse(res, forward)
        return undefined
      } catch (error: unknown) {
        getLogger().error('Error in ConnectRPC EmbeddedWallet forward:', error)
        if (!res.headersSent) {
          return res.status(502).json({
            code: 'UNAVAILABLE',
            message:
              error instanceof Error ? error.message : 'EmbeddedWallet upstream request failed',
          })
        }
        return undefined
      }
    },
  )
}
