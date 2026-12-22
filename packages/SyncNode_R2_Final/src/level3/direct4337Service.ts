import { randomUUID } from 'node:crypto'
import { Router, type RequestHandler } from 'express'
import type pg from 'pg'
import { createPublicClient, http } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { Direct4337Adapter, Direct4337Sponsor } from './direct4337.js'
import type { Direct4337Resolution, Direct4337Settings } from './direct4337Config.js'
import { createDirect4337IssuanceReads, createDirect4337Issuer } from './direct4337Issuance.js'
import { createDirect4337RegistryReads, PostgresDirect4337Registry } from './direct4337Registry.js'
import { createDirect4337Router } from './direct4337Router.js'
import {
  createDirect4337Chain,
  createDirect4337Transport,
  direct4337HttpRpc,
  reconcileDirect4337,
  type Direct4337Rpc,
} from './direct4337Rpc.js'
import { PostgresDirect4337Store } from './direct4337Store.js'

export interface Direct4337ServiceDeps {
  settings: Direct4337Settings
  pool: pg.Pool
  /** Server-side execution RPC; may carry provider credentials. */
  rpcUrl: string
  internalApiKey: string
  log?: (event: { event: string; code: string; path: string; requestId: string }) => void
  /** Defaults to HTTP JSON-RPC at `settings.bundlerUrl`. */
  bundlerRpc?: Direct4337Rpc
  newPlanId?: () => string
}

export interface Direct4337Service {
  router: Router
  adapter: Direct4337Adapter
  store: PostgresDirect4337Store
  registry: PostgresDirect4337Registry
}

/**
 * The one assembly of the Level 3 Direct4337 path, shared by the API server and the scripted E2E:
 * independent chain reads, the authoritative registry issuer, the shared-paymaster sponsor with its
 * Level 3 + shared GLOBAL budgets, and the internal-key router. Throws if a part cannot be built;
 * the caller keeps the path disabled then.
 */
export function assembleDirect4337Service(deps: Direct4337ServiceDeps): Direct4337Service {
  const { settings } = deps
  if (deps.internalApiKey.length < 16) throw new Error('INTERNAL_API_KEY_TOO_SHORT')
  const client = createPublicClient({ transport: http(deps.rpcUrl) })
  const chain = createDirect4337Chain(
    deps.rpcUrl,
    settings.binding,
    settings.minPaymasterStakeWei,
    settings.tokens.map((token) => ({
      chainId: token.chainId,
      address: token.address,
      runtimeCodeHash: token.runtimeCodeHash,
    })),
  )
  const store = new PostgresDirect4337Store(deps.pool, settings.budget)
  const registry = new PostgresDirect4337Registry(deps.pool)
  const signer = privateKeyToAccount(settings.paymasterSignerKey)
  const sponsor = new Direct4337Sponsor(chain, store, settings.sponsor, (hash) =>
    signer.signMessage({ message: { raw: hash } }),
  )
  const bundlerRpc = deps.bundlerRpc ?? direct4337HttpRpc(settings.bundlerUrl)
  const adapter = new Direct4337Adapter(sponsor, createDirect4337Transport(bundlerRpc))
  const issue = createDirect4337Issuer({
    settings,
    registry,
    plans: store,
    expire: (planId) => sponsor.expire(planId),
    reads: { ...createDirect4337RegistryReads(client), ...createDirect4337IssuanceReads(client), ...chain },
    newPlanId: deps.newPlanId ?? randomUUID,
  })
  const router = createDirect4337Router({
    adapter,
    internalApiKey: deps.internalApiKey,
    issue,
    reconcile: (planId) =>
      reconcileDirect4337(adapter, bundlerRpc, chain, planId, settings.issuance.confirmations),
    ...(deps.log === undefined ? {} : { log: deps.log }),
  })
  return { router, adapter, store, registry }
}

/**
 * The `/api/level3/direct` mount. Every request passes the internal key first, whether or not the
 * path is enabled. Enabled only when the flag is on, the settings resolve and the service assembles;
 * otherwise it answers 404 and the reason is logged once (never the error text, which may carry URLs).
 */
export function mountDirect4337(options: {
  flagEnabled: boolean
  resolve: () => Direct4337Resolution
  assemble: (settings: Direct4337Settings) => Pick<Direct4337Service, 'router'>
  requireInternal: RequestHandler
  log: (event: Record<string, unknown>) => void
}): { router: Router; enabled: boolean } {
  const mount = Router()
  mount.use(options.requireInternal)
  let service: Pick<Direct4337Service, 'router'> | null = null
  if (options.flagEnabled) {
    const resolution = options.resolve()
    if (!resolution.enabled) {
      options.log({ event: 'level3-direct4337-disabled', problems: resolution.problems })
    } else {
      try {
        service = options.assemble(resolution.settings)
        options.log({
          event: 'level3-direct4337-enabled',
          network: resolution.settings.network,
          chainId: resolution.settings.chainId,
          generation: resolution.settings.generation.id,
        })
      } catch (error) {
        options.log({
          event: 'level3-direct4337-disabled',
          problems: [
            error instanceof Error && /^[A-Z][A-Z0-9_]{2,63}$/.test(error.message)
              ? error.message
              : 'ASSEMBLY_FAILED',
          ],
        })
      }
    }
  }
  if (service === null) {
    mount.use((_req, res) => {
      res.status(404).json({ error: 'LEVEL3_DIRECT4337_DISABLED' })
    })
  } else {
    mount.use(service.router)
  }
  return { router: mount, enabled: service !== null }
}
