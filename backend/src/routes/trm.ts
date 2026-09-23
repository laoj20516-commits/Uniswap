/**
 * TRM (Token Risk Management) Screen Endpoint
 *
 * This endpoint screens addresses for risk management purposes.
 * It returns whether an address should be blocked.
 *
 * Uses trmService which checks:
 * - Local whitelist/blacklist
 * - Chain-specific risk database (chainRiskDatabase)
 * - External TRM API (e.g. TRM Labs)
 * - On-chain analysis
 */

import { Router, type Request, type Response } from 'express'
import { getLogger } from '../utils/logger.js'
import { validateAndLogResponse } from '../utils/validateTradingApiResponse.js'
import { screenAddress } from './tradingApi/services/trmService.js'
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../utils/validateRequestBody.js'
import { isE2eTrmHealthProbeAddress } from '../constants/e2eHealthProbes.js'

const router = Router()

/**
 * POST /v1/screen
 * Screen an address for risk management
 *
 * Request body:
 * {
 *   address: string
 *   chain?: string  // Optional, for chain-specific risk database lookup
 * }
 *
 * Response:
 * {
 *   block: boolean
 * }
 */
router.post('/v1/screen', async (req: Request, res: Response) => {
  try {
    const parsed = parseRequest<{ address: string; chain?: string }>(req, { apiType: 'TRM' })
    if (!parsed.success) {
      return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
    }
    const { address, chain } = parsed.data

    const response = await screenAddress(
      { address: address.trim(), chain },
      { enableCache: true, strictValidation: false }
    )

    const trimmedAddress = address.trim()
    if (!isE2eTrmHealthProbeAddress(trimmedAddress)) {
      getLogger().debug('TRM screen request', {
        address: trimmedAddress,
        chain: chain ?? undefined,
        block: response.block,
      })
    }

    if (
      (process.env.NODE_ENV === 'development' || process.env.VALIDATE_RESPONSES === 'true') &&
      !isE2eTrmHealthProbeAddress(trimmedAddress)
    ) {
      validateAndLogResponse(response, 'ScreenResponse', 'screen')
    }

    return res.status(200).json(response)
  } catch (error) {
    getLogger().error('Error in TRM screen endpoint:', error)
    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: error instanceof Error ? error.message : 'Unknown error',
    })
  }
})

export default router

