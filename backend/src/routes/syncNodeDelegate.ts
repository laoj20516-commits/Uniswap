/**
 * SyncNode one-authorization (Bounded7702Delegate) proxy for apps/web.
 *
 * The browser never sees SyncNode's INTERNAL_API_KEY: this router holds it and only forwards
 * requests that already prove what they claim. Relayer-paid calls (bootstrap, revoke) are capped
 * per IP, per owner and globally; a bootstrap must carry an EIP-7702 authorization signed by the
 * owner for the configured chain, and only one bootstrap per owner runs at a time.
 *
 * Routes (mounted at `/api/syncnode/delegate`):
 * - GET  /config                          flow switch + token / amount the plan covers
 * - POST /plan            { owner }       → SyncNode delegate-plan (disclosure, delegate, nonce)
 * - POST /bootstrap       { owner, policy, authorization?, replaceDelegation? } → internal delegate-bootstrap
 * - POST /status          { owner, policy } → SyncNode delegate-status (read-only)
 * - GET  /authorization?owner=            → SyncNode effective pull capacity for the token
 * - POST /revoke          { owner, deadline, signature } → SyncNode delegate-revoke
 */
import { Router, type Request, type Response } from 'express'
import { getAddress, isAddressEqual, type Address, type Hex } from 'viem'
import { recoverAuthorizationAddress } from 'viem/experimental'
import { z } from 'zod'
import type { SyncNodeDelegateProxyConfig, SyncNodeRelayLimits } from '../services/syncNode/syncNodeDelegateConfig.js'
import {
  FixedWindowLimiter,
  SYNCNODE_READ_TIMEOUT_MS,
  badRequest,
  clientIp,
  createSyncNodeForwarder,
  requireCsrf,
  tooManyRequests,
} from './syncNodeProxy.js'

const NOT_CONFIGURED = 'SyncNode delegate flow is not configured'

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/)
const decimal = z.string().regex(/^\d+$/)
const bytes32 = z.string().regex(/^0x[0-9a-fA-F]{64}$/)
const hexBytes = z
  .string()
  .regex(/^0x[0-9a-fA-F]+$/)
  .refine((value) => value.length % 2 === 0 && value.length <= 2 + 2 * 1024, 'expected whole bytes')

const policySchema = z.object({
  permit2: address,
  spender: address,
  token: address,
  relayer: address,
  amount: decimal,
  permit2Ttl: z.number().int().positive(),
  bootstrapDeadline: z.number().int().positive(),
})

const authorizationSchema = z.object({
  chainId: z.number().int().nonnegative(),
  address,
  nonce: z.number().int().nonnegative(),
  r: bytes32,
  s: bytes32,
  yParity: z.number().int().min(0).max(1),
})

const bootstrapSchema = z.object({
  owner: address,
  policy: policySchema,
  authorization: authorizationSchema.optional(),
  replaceDelegation: address.optional(),
})

type BootstrapBody = z.infer<typeof bootstrapSchema>

export interface SyncNodeDelegateRouterOptions {
  now?: () => number
}

export function createSyncNodeDelegateRouter(
  config: SyncNodeDelegateProxyConfig | null,
  options: SyncNodeDelegateRouterOptions = {},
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

  const limits: SyncNodeRelayLimits = config.limits
  const limiter = new FixedWindowLimiter(limits.windowMs, options.now)
  const bootstrapsInFlight = new Set<string>()
  const { forward, sendRead, sendRelay } = createSyncNodeForwarder(config)

  function takeRelayBudget(req: Request, res: Response, owner: Address, action: string): boolean {
    const ok =
      limiter.take(`${action}:ip:${clientIp(req)}`, limits.perIp) &&
      limiter.take(`${action}:owner:${owner.toLowerCase()}`, limits.perOwner) &&
      limiter.take(`${action}:global`, limits.global)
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
      requiredAmount: config.requiredAmount.toString(),
    })
  })

  router.post('/plan', requireCsrf, async (req, res) => {
    const parsed = z.object({ owner: address }).safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    if (!limiter.take(`plan:ip:${clientIp(req)}`, limits.perIp * 6)) {
      tooManyRequests(res)
      return
    }
    sendRead(
      res,
      await forward('POST', '/api/onboarding/delegate-plan', {
        body: {
          owner: getAddress(parsed.data.owner),
          token: config.token,
          requiredAmount: config.requiredAmount.toString(),
        },
        timeoutMs: SYNCNODE_READ_TIMEOUT_MS,
      }),
    )
  })

  router.post('/bootstrap', requireCsrf, async (req, res) => {
    const parsed = bootstrapSchema.safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    const body: BootstrapBody = parsed.data
    const owner = getAddress(body.owner)
    if (!isAddressEqual(getAddress(body.policy.token), config.token)) {
      res.status(400).json({ error: 'policy token is not the token this flow serves' })
      return
    }
    if (body.authorization) {
      if (body.authorization.chainId !== config.chainId) {
        res.status(400).json({ error: `authorization must name chain ${config.chainId}` })
        return
      }
      let signer: Address
      try {
        signer = await recoverAuthorizationAddress({
          authorization: {
            contractAddress: getAddress(body.authorization.address),
            chainId: body.authorization.chainId,
            nonce: body.authorization.nonce,
            r: body.authorization.r as Hex,
            s: body.authorization.s as Hex,
            yParity: body.authorization.yParity,
          },
        })
      } catch {
        res.status(401).json({ error: 'authorization signature is malformed' })
        return
      }
      if (!isAddressEqual(signer, owner)) {
        res.status(401).json({ error: 'authorization is not signed by the owner' })
        return
      }
    }
    const ownerKey = owner.toLowerCase()
    if (bootstrapsInFlight.has(ownerKey)) {
      res.status(409).json({ error: 'A bootstrap for this owner is already in progress', code: 'BOOTSTRAP_IN_PROGRESS' })
      return
    }
    if (!takeRelayBudget(req, res, owner, 'bootstrap')) {
      return
    }
    bootstrapsInFlight.add(ownerKey)
    try {
      sendRelay(
        res,
        await forward('POST', '/api/onboarding/delegate-bootstrap', {
          body: {
            owner,
            policy: body.policy,
            ...(body.authorization ? { authorization: body.authorization } : {}),
            ...(body.replaceDelegation ? { replaceDelegation: getAddress(body.replaceDelegation) } : {}),
          },
          internal: true,
          timeoutMs: config.bootstrapTimeoutMs,
        }),
      )
    } finally {
      bootstrapsInFlight.delete(ownerKey)
    }
  })

  router.post('/status', requireCsrf, async (req, res) => {
    const parsed = z.object({ owner: address, policy: policySchema }).safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    if (!limiter.take(`status:ip:${clientIp(req)}`, limits.perIp * 30)) {
      tooManyRequests(res)
      return
    }
    sendRead(
      res,
      await forward('POST', '/api/onboarding/delegate-status', {
        body: { owner: getAddress(parsed.data.owner), policy: parsed.data.policy },
        timeoutMs: SYNCNODE_READ_TIMEOUT_MS,
      }),
    )
  })

  router.get('/authorization', async (req, res) => {
    const parsed = address.safeParse(req.query.owner)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    if (!limiter.take(`authorization:ip:${clientIp(req)}`, limits.perIp * 30)) {
      tooManyRequests(res)
      return
    }
    const query = new URLSearchParams({ owner: getAddress(parsed.data), token: config.token })
    sendRead(res, await forward('GET', `/api/permit2/allowance?${query.toString()}`, { timeoutMs: SYNCNODE_READ_TIMEOUT_MS }))
  })

  router.post('/revoke', requireCsrf, async (req, res) => {
    const parsed = z.object({ owner: address, deadline: decimal, signature: hexBytes }).safeParse(req.body)
    if (!parsed.success) {
      badRequest(res, parsed.error)
      return
    }
    const owner = getAddress(parsed.data.owner)
    if (!takeRelayBudget(req, res, owner, 'revoke')) {
      return
    }
    sendRelay(
      res,
      await forward('POST', '/api/onboarding/delegate-revoke', {
        body: { owner, token: config.token, deadline: parsed.data.deadline, signature: parsed.data.signature },
        timeoutMs: config.bootstrapTimeoutMs,
      }),
    )
  })

  return router
}
