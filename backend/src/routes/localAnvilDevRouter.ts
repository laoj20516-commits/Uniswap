/**
 * Dev-only: fund connected wallets on local Anvil + bust Portfolio GraphQL cache.
 * @see fundLocalAnvilWalletService.ts
 */
import { Router, type Request, type Response } from 'express'
import {
  fundLocalAnvilWallet,
  isLocalAnvilDevFundEnabled,
} from '../services/fundLocalAnvilWalletService.js'
import { getLogger } from '../utils/logger.js'

const router = Router()

router.post('/anvil/fund', async (req: Request, res: Response) => {
  if (!isLocalAnvilDevFundEnabled()) {
    return res.status(404).json({ error: 'Not found' })
  }

  const rawAddress =
    (typeof req.body?.address === 'string' ? req.body.address : undefined)?.trim() ||
    (typeof req.query?.address === 'string' ? req.query.address : undefined)?.trim()

  if (!rawAddress) {
    return res.status(400).json({
      error: 'Missing address',
      hint: 'POST JSON { "address": "0x…" } with your connected wallet address',
    })
  }

  try {
    const result = await fundLocalAnvilWallet(rawAddress)
    return res.status(200).json(result)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    getLogger().warn('localAnvilDev: fund failed', { address: rawAddress, message })
    return res.status(400).json({ error: message })
  }
})

router.get('/anvil/fund/enabled', (_req: Request, res: Response) => {
  return res.status(200).json({ enabled: isLocalAnvilDevFundEnabled() })
})

export default router
