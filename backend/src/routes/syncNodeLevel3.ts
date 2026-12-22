/**
 * Level 3 (MetaMask EIP-7702 + policy spender) proxy surface.
 * Independent from `/api/syncnode/permit2`. Until Phase 0 allowlists a real MetaMask
 * delegate implementation, capability and plan endpoints return unsupported — they never
 * silently fall back to Controlled4337 / Level 2.
 */
import { Router, type Request, type Response } from 'express'
import { getAddress, type Address } from 'viem'
import { z } from 'zod'
import type { SyncNodeDelegateProxyConfig } from '../services/syncNode/syncNodeDelegateConfig.js'
import type { SyncNodeLevel3DirectConfig } from '../services/syncNode/syncNodeLevel3DirectConfig.js'
import { createSyncNodeLevel3DirectRouter } from './syncNodeLevel3Direct.js'
import { badRequest, requireCsrf } from './syncNodeProxy.js'

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/)

const capabilitiesBody = z.object({
  owner: address,
  chainId: z.number().int().positive(),
})

export type Level3WalletSupport = 'supported' | 'unsupported' | 'unknown'

export function createSyncNodeLevel3Router(
  config: SyncNodeDelegateProxyConfig | null,
  direct: SyncNodeLevel3DirectConfig = { enabled: false },
): Router {
  const router = Router()
  // Separate V6.4.2 Direct4337 branch (own switch, default off). The EIP-7702 routes below stay unsupported.
  router.use('/direct', createSyncNodeLevel3DirectRouter(config, direct))

  router.get('/config', (_req: Request, res: Response) => {
    if (!config) {
      res.status(200).json({
        enabled: false,
        reason: 'SyncNode is not configured',
        level3WalletSupport: 'unsupported' as Level3WalletSupport,
        phase0AllowlistEmpty: true,
      })
      return
    }
    res.status(200).json({
      enabled: true,
      chainId: config.chainId,
      token: config.token,
      amount: config.requiredAmount.toString(),
      /**
       * Phase 0 gate: empty allowlist ⇒ MetaMask path not proven.
       * Allowlist only after full evidence (delegate code/upgrade, wallet sig+batch encoding,
       * EOA executor+owner, EntryPoint/Paymaster, negatives, backend verify) — not merely 7702 set.
       * validateLevel3Sponsorship ≠ Stub→Final→send wired. Never flip via local private keys.
       */
      level3WalletSupport: 'unsupported' as Level3WalletSupport,
      phase0AllowlistEmpty: true,
      message:
        'Level 3 Phase 0 unsupported until full MetaMask execution evidence; keep Level 2 / ERC-2612. Sepolia/mainnet BLOCKED.',
    })
  })

  router.post('/capabilities', requireCsrf, (req: Request, res: Response) => {
    if (!config) {
      res.status(400).json({ error: 'SyncNode Level 3 is not configured' })
      return
    }
    const parsed = capabilitiesBody.safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    if (parsed.data.chainId !== config.chainId) {
      res.status(400).json({ error: `This flow serves chain ${config.chainId}`, code: 'WRONG_CHAIN' })
      return
    }
    let owner: Address
    try {
      owner = getAddress(parsed.data.owner)
    } catch {
      res.status(400).json({ error: 'Invalid owner address' })
      return
    }
    res.status(200).json({
      owner,
      executionAccount: owner,
      chainId: parsed.data.chainId,
      support: 'unsupported' as Level3WalletSupport,
      delegateImplementation: null,
      entryPoint: null,
      needsDelegationSetup: true,
      reason:
        'No MetaMask EIP-7702 delegate implementation is allowlisted yet; Level 3 remains unsupported until Phase 0 real-wallet proof',
    })
  })

  router.post('/plan', requireCsrf, (req: Request, res: Response) => {
    if (!config) {
      res.status(400).json({ error: 'SyncNode Level 3 is not configured' })
      return
    }
    const parsed = capabilitiesBody.safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    res.status(422).json({
      error: 'LEVEL3_WALLET_UNSUPPORTED',
      message:
        'Cannot issue a Level 3 plan: MetaMask EIP-7702 path is not proven (Phase 0). Use Level 2 / ERC-2612 Sponsored Executor instead.',
      support: 'unsupported',
    })
  })

  return router
}
