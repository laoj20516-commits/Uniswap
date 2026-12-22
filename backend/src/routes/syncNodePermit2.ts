/**
 * Gas-free onboarding for apps/web, fronting SyncNode's internal `/api/permit2/plans` routes.
 * SyncNode picks the plan's `method` from chain state: PERMIT2 (allowance already covers →
 * PermitSingle → relayed activation), ERC2612 (one token permit → relayed activation) or
 * ACCOUNT_BATCH (Level 2: one UserOperation from the owner's Controlled4337Account, paid by the
 * project paymaster through `/paymaster` and sent through `/bundler`), else 422 NO_SPONSORED_PATH.
 * Bodies pass through unchanged.
 *
 * The browser picks nothing but its own address and what its wallet reported: token, amount and
 * chain come from server config, SyncNode persists the plan and the permit it builds, and every
 * later step names the plan by id. Activation is idempotent per plan in SyncNode; a timeout here
 * is UNKNOWN, never a retry.
 *
 * Routes (mounted at `/api/syncnode/permit2`):
 * - GET  /config
 * - POST /plan       { owner, chainId, wallet? }  → SyncNode creates and stores the plan
 * - POST /permit     { planId, owner }            → saved PermitSingle or EIP-2612 permit to sign
 * - POST /activate   { planId, owner, signature } → relayer submits the activation once
 * - GET  /status/:planId                          → activation state from chain evidence
 * - GET  /execution-account?controller=           → the controller's Level 2 account for the pinned token
 *                                                   and its `emergencyExit` call (the controller sends and pays)
 * - POST /calls-status { planId, owner, planToken, status, atomic, receipts } → the wallet's EIP-5792
 *                                                   `wallet_getCallsStatus`; 600 / non-atomic fails the plan
 * - POST /paymaster  ERC-7677 JSON-RPC            → SyncNode's paymaster gate (Sponsored Approval Plan V2,
 *                                                   two-stage); no cookie, no CSRF (a wallet may call it directly)
 * - POST /bundler    ERC-4337 JSON-RPC            → SyncNode's restricted bundler RPC (EntryPoint v0.7, project
 *                                                   paymaster only); the bundler URL and key stay server-side
 */
import { Router, type Request, type Response } from 'express'
import { getAddress, type Address } from 'viem'
import { z } from 'zod'
import type { SyncNodeDelegateProxyConfig } from '../services/syncNode/syncNodeDelegateConfig.js'
import {
  FixedWindowLimiter,
  SYNCNODE_READ_TIMEOUT_MS,
  SYNCNODE_RELAY_TIMEOUT_MS,
  badRequest,
  clientIp,
  createSyncNodeForwarder,
  requireCsrf,
  tooManyRequests,
} from './syncNodeProxy.js'

const NOT_CONFIGURED = 'SyncNode Permit2 flow is not configured'

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/)
const planId = z.string().uuid()
/** What `wallet_getCapabilities` reported for the owner on this chain (EIP-5792 / ERC-7677). */
const walletCapabilities = z.object({
  atomic: z.enum(['supported', 'ready', 'unsupported']).nullable(),
  paymasterService: z.boolean(),
})
/** One ERC-7677 JSON-RPC call; SyncNode checks method, chain and calls before the paymaster sees it. */
const paymasterRpc = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.number(), z.string()]),
  method: z.string().max(64),
  params: z.array(z.unknown()).max(4),
})
/** One ERC-4337 bundler JSON-RPC call; SyncNode allows only Level 2 operations and lookups. */
const bundlerRpc = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.number(), z.string()]),
  method: z.string().max(64),
  params: z.array(z.unknown()).max(3).optional(),
})
/** The wallet's EIP-5792 `wallet_getCallsStatus` for the plan's batch; SyncNode treats it as a hint except 600 / non-atomic. */
const walletCallsStatus = z.object({
  planId,
  owner: address,
  /** Returned once with the plan; only its creator can report on it. */
  planToken: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  status: z.number().int().min(100).max(999),
  atomic: z.boolean().nullable(),
  receipts: z
    .array(z.object({ status: z.enum(['0x0', '0x1']), transactionHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) }))
    .max(16),
})
/** 65-byte ECDSA, or a longer ERC-1271 blob up to 2 KiB. */
const signature = z
  .string()
  .regex(/^0x[0-9a-fA-F]+$/)
  .refine((value) => value.length % 2 === 0 && value.length >= 2 + 2 * 64 && value.length <= 2 + 2 * 2048, 'expected signature bytes')

export interface SyncNodePermit2RouterOptions {
  now?: () => number
}

export function createSyncNodePermit2Router(
  config: SyncNodeDelegateProxyConfig | null,
  options: SyncNodePermit2RouterOptions = {},
): Router {
  const router = Router()

  if (config === null) {
    router.get('/config', (_req, res) => {
      res.json({ enabled: false })
    })
    router.use((_req, res) => {
      res.status(404).json({ error: NOT_CONFIGURED })
    })
    return router
  }

  const { limits } = config
  const limiter = new FixedWindowLimiter(limits.windowMs, options.now)
  const activationsInFlight = new Set<string>()
  const { forward, sendRead, sendRelay } = createSyncNodeForwarder(config)

  function takeRead(req: Request, res: Response, action: string, factor: number): boolean {
    if (limiter.take(`permit2-${action}:ip:${clientIp(req)}`, limits.perIp * factor)) {
      return true
    }
    tooManyRequests(res)
    return false
  }

  /** Keyed by owner and caller IP: the owner is public, so a bucket by owner alone lets anyone drain it. */
  function ownerKey(action: string, req: Request, owner: Address): string {
    return `permit2-${action}:owner:${owner.toLowerCase()}:ip:${clientIp(req)}`
  }

  function takeRelayBudget(req: Request, res: Response, owner: Address): boolean {
    const ok =
      limiter.take(`permit2-activate:ip:${clientIp(req)}`, limits.perIp) &&
      limiter.take(ownerKey('activate', req, owner), limits.perOwner) &&
      limiter.take('permit2-activate:global', limits.global)
    if (!ok) {
      tooManyRequests(res)
    }
    return ok
  }

  router.get('/config', (_req, res) => {
    res.json({
      enabled: true,
      chainId: config.chainId,
      token: config.token,
      amount: config.requiredAmount.toString(),
    })
  })

  router.post('/plan', requireCsrf, async (req, res) => {
    const parsed = z
      .object({ owner: address, chainId: z.number().int().positive(), wallet: walletCapabilities.optional() })
      .safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    if (parsed.data.chainId !== config.chainId) {
      res.status(400).json({ error: `This flow serves chain ${config.chainId}`, code: 'WRONG_CHAIN' })
      return
    }
    const owner = getAddress(parsed.data.owner)
    if (!takeRead(req, res, 'plan', 6)) {
      return
    }
    if (!limiter.take(ownerKey('plan', req, owner), limits.perOwner * 10)) {
      tooManyRequests(res)
      return
    }
    sendRead(
      res,
      await forward('POST', '/api/permit2/plans', {
        body: {
          owner,
          token: config.token,
          amount: config.requiredAmount.toString(),
          ...(parsed.data.wallet ? { wallet: parsed.data.wallet } : {}),
        },
        internal: true,
        timeoutMs: SYNCNODE_READ_TIMEOUT_MS,
      }),
    )
  })

  router.post('/paymaster', async (req, res) => {
    const parsed = paymasterRpc.safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    // A wallet asks for stub data and then paymaster data per UserOperation, and may retry gas estimation.
    if (!takeRead(req, res, 'paymaster', 20)) {
      return
    }
    sendRead(res, await forward('POST', '/api/paymaster', { body: parsed.data, timeoutMs: SYNCNODE_READ_TIMEOUT_MS }))
  })

  router.post('/bundler', async (req, res) => {
    const parsed = bundlerRpc.safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    // One operation is estimated, sent, then its receipt polled until it lands.
    if (!takeRead(req, res, 'bundler', 60)) {
      return
    }
    sendRead(res, await forward('POST', '/api/bundler', { body: parsed.data, timeoutMs: SYNCNODE_READ_TIMEOUT_MS }))
  })

  router.post('/permit', requireCsrf, async (req, res) => {
    const parsed = z.object({ planId, owner: address }).safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    if (!takeRead(req, res, 'permit', 6)) {
      return
    }
    sendRead(
      res,
      await forward('POST', `/api/permit2/plans/${parsed.data.planId}/permit`, {
        body: { owner: getAddress(parsed.data.owner) },
        internal: true,
        timeoutMs: SYNCNODE_READ_TIMEOUT_MS,
      }),
    )
  })

  router.post('/activate', requireCsrf, async (req, res) => {
    const parsed = z.object({ planId, owner: address, signature }).safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    const owner = getAddress(parsed.data.owner)
    const key = parsed.data.planId
    if (activationsInFlight.has(key)) {
      // Same plan, same idempotency key: its outcome is still open, so this is not a refusal.
      res.status(202).json({ status: 'QUEUED' })
      return
    }
    if (!takeRelayBudget(req, res, owner)) {
      return
    }
    activationsInFlight.add(key)
    try {
      sendRelay(
        res,
        await forward('POST', `/api/permit2/plans/${key}/activate`, {
          body: { owner, signature: parsed.data.signature },
          internal: true,
          timeoutMs: SYNCNODE_RELAY_TIMEOUT_MS,
        }),
      )
    } finally {
      activationsInFlight.delete(key)
    }
  })

  router.post('/calls-status', requireCsrf, async (req, res) => {
    const parsed = walletCallsStatus.safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    if (!takeRead(req, res, 'calls-status', 60)) {
      return
    }
    const { planId: id, owner, ...report } = parsed.data
    sendRead(
      res,
      await forward('POST', `/api/permit2/plans/${id}/calls-status`, {
        body: { owner: getAddress(owner), ...report },
        internal: true,
        timeoutMs: SYNCNODE_READ_TIMEOUT_MS,
      }),
    )
  })

  router.get('/execution-account', async (req, res) => {
    const parsed = address.safeParse(req.query.controller)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    if (!takeRead(req, res, 'execution-account', 30)) {
      return
    }
    const query = new URLSearchParams({ controller: getAddress(parsed.data), token: config.token })
    sendRead(
      res,
      await forward('GET', `/api/permit2/execution-account?${query.toString()}`, { timeoutMs: SYNCNODE_READ_TIMEOUT_MS }),
    )
  })

  router.get('/status/:planId', async (req, res) => {
    const parsed = planId.safeParse(req.params.planId)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    if (!takeRead(req, res, 'status', 60)) {
      return
    }
    sendRead(
      res,
      await forward('GET', `/api/permit2/plans/${parsed.data}`, { internal: true, timeoutMs: SYNCNODE_READ_TIMEOUT_MS }),
    )
  })

  return router
}
