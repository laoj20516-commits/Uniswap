/**
 * POST /v1/interface-data-api/forward — replay mirrored Data API operations against the official gateway.
 *
 * Body: { "document": "web/TokenSpotPrice.graphql", "operationName": "TokenSpotPrice", "variables": { ... } }
 *
 * Enable: INTERFACE_DATA_API_FORWARD_ENABLED=true (uses TOKEN_MARKET_UPSTREAM_GRAPHQL_URL / ORIGIN when set).
 */
import { Router } from 'express'
import type { Request, Response } from 'express'
import {
  forwardMirroredInterfaceOperation,
  readInterfaceDataApiForwardEnv,
} from '../graphql/services/interfaceDataApiForwarder.js'

const router = Router()

const DOCUMENT_RE = /^[a-zA-Z0-9_\-/]+\.graphql$/

router.post('/forward', async (req: Request, res: Response) => {
  const env = readInterfaceDataApiForwardEnv()
  if (!env.enabled) {
    return res.status(403).json({
      errors: [
        {
          message:
            'Interface Data API forward is disabled. Set INTERFACE_DATA_API_FORWARD_ENABLED=true (and optionally TOKEN_MARKET_UPSTREAM_GRAPHQL_URL).',
        },
      ],
    })
  }

  const body = req.body as Record<string, unknown> | undefined
  const document = body?.document
  const operationName = body?.operationName
  const variables = body?.variables

  if (typeof document !== 'string' || !DOCUMENT_RE.test(document)) {
    return res.status(400).json({
      errors: [{ message: 'Invalid "document": use a path under uniswap-data-api-mirror, e.g. web/TokenSpotPrice.graphql' }],
    })
  }
  if (typeof operationName !== 'string' || !/^\w+$/.test(operationName)) {
    return res.status(400).json({
      errors: [{ message: 'Invalid "operationName": must match /^\\w+$/' }],
    })
  }

  const result = await forwardMirroredInterfaceOperation({
    documentRelativePath: document,
    operationName,
    variables,
  })

  if (!result.ok) {
    const payload =
      result.status === 400
        ? { errors: [{ message: result.message, ...(result.details != null ? { extensions: { details: result.details } } : {}) }] }
        : { errors: [{ message: result.message }] }
    return res.status(result.status).json(payload)
  }

  return res.status(result.status).json(result.body)
})

export default router
