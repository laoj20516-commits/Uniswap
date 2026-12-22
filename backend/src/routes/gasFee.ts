/**
 * Gas Service — POST /v1/gas-fee (and /api/v1/gas-fee via /api mount)
 *
 * Register before the generic Cloudflare Gateway proxy so /api/v1/gas-fee is handled locally.
 */

import { Router, type Request, type Response } from 'express'
import { getLogger } from '../utils/logger.js'
import {
  GasFeeRequestSchema,
  estimateGasFeeForTransaction,
} from './gasFeeService.js'

const router = Router()

router.post('/v1/gas-fee', async (req: Request, res: Response) => {
  try {
    const parsed = GasFeeRequestSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: parsed.error.flatten().formErrors.join('; ') || 'Invalid request body',
      })
    }

    const result = await estimateGasFeeForTransaction(parsed.data)

    if ('errorCode' in result) {
      if (result.errorCode === 'RequestValidationError') {
        return res.status(400).json(result)
      }
      return res.status(503).json(result)
    }

    return res.status(200).json(result)
  } catch (error) {
    getLogger().error('gasFee', 'POST /v1/gas-fee', 'Unhandled error', {
      error: error instanceof Error ? error.message : String(error),
    })
    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: error instanceof Error ? error.message : 'Unknown error',
    })
  }
})

export default router
