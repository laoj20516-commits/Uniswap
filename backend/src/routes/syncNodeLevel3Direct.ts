/**
 * Level 3 Direct4337 proxy for apps/web, fronting SyncNode's internal `/api/level3/direct/*` routes
 * (V6.4.2: one explicit approval + one UserOperation signature; the project paymaster pays).
 *
 * The browser names only its controller address, the chain and, after `/plan`, the plan id and hash.
 * Policy, execution account, spender, token, pins, fees and sponsorship all come from SyncNode's
 * authoritative registry; nothing the browser sends can change them. SyncNode's INTERNAL_API_KEY is
 * added here and never leaves the server.
 *
 * Routes (mounted at `/api/syncnode/level3/direct`; all 404 unless SYNCNODE_LEVEL3_DIRECT_ENABLED=true):
 * - GET  /config
 * - POST /plan     { controller, chainId }                          → issued (or still open) plan
 * - POST /prepare  { controller, chainId, planId, planHash }        → sponsored operation + typed data to sign
 * - POST /submit   { controller, chainId, planId, planHash, signature } → submits once; timeout = UNKNOWN
 * - POST /status   { controller, chainId, planId, planHash }        → reconciled state from chain evidence
 */
import { Router, type Request, type Response } from 'express'
import { getAddress, type Address } from 'viem'
import { z } from 'zod'
import type { SyncNodeDelegateProxyConfig } from '../services/syncNode/syncNodeDelegateConfig.js'
import type { SyncNodeLevel3DirectConfig } from '../services/syncNode/syncNodeLevel3DirectConfig.js'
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

const DISABLED = 'LEVEL3_DIRECT_DISABLED'
const SYNCNODE_PATH = '/api/level3/direct'

const controllerField = z.string().regex(/^0x[0-9a-fA-F]{40}$/)
const chainIdField = z.number().int().positive()
const planBody = z.object({ controller: controllerField, chainId: chainIdField }).strict()
const boundPlanBody = z
  .object({
    controller: controllerField,
    chainId: chainIdField,
    planId: z.string().uuid(),
    planHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  })
  .strict()
/** The controller's 65-byte EIP-712 signature over the account's ControlledUserOperation(userOpHash). */
const submitBody = boundPlanBody.extend({ signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/) }).strict()

export interface SyncNodeLevel3DirectRouterOptions {
  now?: () => number
}

export function createSyncNodeLevel3DirectRouter(
  proxy: SyncNodeDelegateProxyConfig | null,
  direct: SyncNodeLevel3DirectConfig,
  options: SyncNodeLevel3DirectRouterOptions = {},
): Router {
  const router = Router()
  if (proxy === null || !direct.enabled) {
    router.get('/config', (_req, res) => {
      res.json({ enabled: false })
    })
    router.use((_req, res) => {
      res.status(404).json({ error: DISABLED })
    })
    return router
  }

  const { limits } = direct
  const limiter = new FixedWindowLimiter(limits.windowMs, options.now)
  const submitsInFlight = new Set<string>()
  const { forward, sendRead, sendRelay } = createSyncNodeForwarder(proxy)

  function wrongChain(res: Response, chainId: number): boolean {
    if (chainId === proxy?.chainId) {
      return false
    }
    res.status(400).json({ error: `This flow serves chain ${String(proxy?.chainId)}`, code: 'WRONG_CHAIN' })
    return true
  }
  /** Read-like steps: per caller IP (scaled) and per controller + IP. */
  function takeStep(req: Request, res: Response, action: string, controller: Address, factor: number): boolean {
    const ip = clientIp(req)
    const ok =
      limiter.take(`l3d-${action}:ip:${ip}`, limits.perIp * factor) &&
      limiter.take(`l3d-${action}:controller:${controller.toLowerCase()}:ip:${ip}`, limits.perController * factor)
    if (!ok) {
      tooManyRequests(res)
    }
    return ok
  }
  /** Steps that reserve sponsor budget or submit: also bounded globally. */
  function takeSponsored(req: Request, res: Response, action: string, controller: Address): boolean {
    const ok = takeStep(req, res, action, controller, 1)
    if (!ok) {
      return false
    }
    if (!limiter.take(`l3d-${action}:global`, limits.global)) {
      tooManyRequests(res)
      return false
    }
    return true
  }

  router.get('/config', (_req, res) => {
    res.json({ enabled: true, chainId: proxy.chainId })
  })

  router.post('/plan', requireCsrf, async (req, res) => {
    const parsed = planBody.safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    if (wrongChain(res, parsed.data.chainId)) {
      return
    }
    const controller = getAddress(parsed.data.controller)
    if (!takeStep(req, res, 'plan', controller, 4)) {
      return
    }
    sendRead(
      res,
      await forward('POST', `${SYNCNODE_PATH}/plan`, {
        body: { controller, chainId: parsed.data.chainId },
        internal: true,
        timeoutMs: SYNCNODE_READ_TIMEOUT_MS,
      }),
    )
  })

  router.post('/prepare', requireCsrf, async (req, res) => {
    const parsed = boundPlanBody.safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    if (wrongChain(res, parsed.data.chainId)) {
      return
    }
    const controller = getAddress(parsed.data.controller)
    if (!takeSponsored(req, res, 'prepare', controller)) {
      return
    }
    // Estimation + final sponsorship; SyncNode returns the persisted sponsorship on a retry, so a timeout is retryable.
    sendRead(
      res,
      await forward('POST', `${SYNCNODE_PATH}/prepare`, {
        body: { ...parsed.data, controller },
        internal: true,
        timeoutMs: SYNCNODE_RELAY_TIMEOUT_MS,
      }),
    )
  })

  router.post('/submit', requireCsrf, async (req, res) => {
    const parsed = submitBody.safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    if (wrongChain(res, parsed.data.chainId)) {
      return
    }
    const controller = getAddress(parsed.data.controller)
    const key = parsed.data.planId
    if (submitsInFlight.has(key)) {
      // Same plan: its submission outcome is still open, so this is not a refusal.
      res.status(202).json({ state: 'SUBMITTING' })
      return
    }
    if (!takeSponsored(req, res, 'submit', controller)) {
      return
    }
    submitsInFlight.add(key)
    try {
      sendRelay(
        res,
        await forward('POST', `${SYNCNODE_PATH}/submit`, {
          body: { ...parsed.data, controller },
          internal: true,
          timeoutMs: SYNCNODE_RELAY_TIMEOUT_MS,
        }),
      )
    } finally {
      submitsInFlight.delete(key)
    }
  })

  router.post('/status', requireCsrf, async (req, res) => {
    const parsed = boundPlanBody.safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    if (wrongChain(res, parsed.data.chainId)) {
      return
    }
    const controller = getAddress(parsed.data.controller)
    if (!takeStep(req, res, 'status', controller, 40)) {
      return
    }
    sendRead(
      res,
      await forward('POST', `${SYNCNODE_PATH}/status`, {
        body: { ...parsed.data, controller },
        internal: true,
        timeoutMs: SYNCNODE_READ_TIMEOUT_MS,
      }),
    )
  })

  return router
}
