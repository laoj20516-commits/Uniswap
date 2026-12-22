/**
 * 可选本地参考 BFF：与 feeDataExternalAdapter 的 proxy_json 约定一致。
 * POST /token-fees，body: { chain, chainId, address, token }
 * - 若 body 已是可识别 Fee JSON（含嵌套），经 normalize 后原样返回；
 * - 否则在配置了 Blockaid API Key 且未禁用 FEEDATA_ADAPTER_BLOCKAID 时，按官方 API POST v0/token/scan，
 *   将响应中的 fees 等字段经 normalizeExternalFeePayload 转为 GraphQL FeeData 形状；
 * - 否则返回 0 bps 占位（仅开发/联调）。
 *
 * 启用路由：FEEDATA_ADAPTER_REFERENCE_ENABLED=true
 * GraphQL 侧示例：FEEDATA_ADAPTER_URL=http://localhost:4000/v1/fee-data-adapter/token-fees
 *
 * Blockaid：BLOCKAID_API_KEY（或 BLOCKAID_CLIENT_API_KEY）、可选 BLOCKAID_BASE_URL
 */
import { Router, type Request, type Response } from 'express'
import { config } from '../config/env.js'
import { getLogger } from '../utils/logger.js'
import { normalizeExternalFeePayload } from '../graphql/services/feeDataExternalAdapter.js'
import { GraphQLTypename } from '../types/graphql.js'
import { resolveBlockaidTokenScanChainSlug } from '../services/blockaid/blockaidTokenScanChain.js'
import {
  postBlockaidTokenScan,
  BlockaidTokenScanHttpError,
} from '../services/blockaid/blockaidTokenScanClient.js'

const router = Router()

router.post('/token-fees', async (req: Request, res: Response) => {
  try {
    const normalized = normalizeExternalFeePayload(req.body)
    if (normalized) {
      return res.status(200).json(normalized)
    }

    const apiKey = config.feeData.blockaidApiKey
    const blockaidOn =
      config.feeData.adapterBlockaidEnabled && typeof apiKey === 'string' && apiKey.length > 0

    if (blockaidOn) {
      const body = req.body as Record<string, unknown>
      const chainSlug = resolveBlockaidTokenScanChainSlug(body)
      const addrRaw = body.address ?? body.token
      const address = typeof addrRaw === 'string' ? addrRaw.trim() : ''

      if (chainSlug && address) {
        try {
          const timeout = config.feeData.externalTimeoutMs ?? 5000
          const raw = await postBlockaidTokenScan(
            apiKey,
            config.feeData.blockaidBaseUrl,
            { address, chain: chainSlug },
            timeout,
          )
          const fromBlockaid = normalizeExternalFeePayload(raw)
          if (fromBlockaid) {
            return res.status(200).json(fromBlockaid)
          }
          getLogger().warn('feeDataAdapterReference: Blockaid response not normalizable to FeeData', {
            chain: chainSlug,
          })
        } catch (e) {
          if (e instanceof BlockaidTokenScanHttpError) {
            getLogger().warn('feeDataAdapterReference: Blockaid token scan HTTP error', {
              status: e.status,
              chain: chainSlug,
            })
            return res.status(502).json({
              error: 'blockaid_token_scan_failed',
              status: e.status,
            })
          }
          getLogger().warn('feeDataAdapterReference: Blockaid token scan failed', {
            error: e instanceof Error ? e.message : String(e),
            chain: chainSlug,
          })
          return res.status(502).json({ error: 'blockaid_token_scan_failed' })
        }
      } else {
        getLogger().debug('feeDataAdapterReference: Blockaid skipped (no chain slug or address)', {
          chainSlug,
          hasAddress: Boolean(address),
        })
      }
    }

    getLogger().debug('feeDataAdapterReference: stub 0 bps', {
      chain: req.body?.chain,
      chainId: req.body?.chainId,
      address: req.body?.address ?? req.body?.token,
    })
    return res.status(200).json({
      sellFeeBps: '0',
      buyFeeBps: '0',
      feeTakenOnTransfer: false,
      externalTransferFailed: false,
      sellReverted: false,
      __typename: GraphQLTypename.FeeData,
    })
  } catch (e) {
    getLogger().warn('feeDataAdapterReference: error', { error: e instanceof Error ? e.message : String(e) })
    return res.status(500).json({ error: 'fee-data-adapter reference failed' })
  }
})

export default router
