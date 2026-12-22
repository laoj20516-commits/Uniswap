import express, { Router } from 'express'
import { keccak256, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { requireInternalApiKey } from '../src/auth/middleware.js'
import { resolveDirect4337Settings, type Direct4337Resolution } from '../src/level3/direct4337Config.js'
import { mountDirect4337 } from '../src/level3/direct4337Service.js'
import { ENTRY_POINT_V07 } from '../src/sponsored/plan.js'

const KEY = 'local-test-internal-service-key'
const signerKey: Hex = `0x${'22'.repeat(32)}`
const address = (n: number): Address => `0x${n.toString(16).padStart(40, '0')}`
const pin = keccak256('0x6000')

function enabledResolution(): Direct4337Resolution {
  return resolveDirect4337Settings(
    { enabled: true, configPath: 'x', dailyBudgetWei: 10n ** 17n, maxFeeWei: 10n ** 10n },
    () =>
      JSON.stringify({
        schemaVersion: 1,
        network: 'anvil-sepolia-fork',
        chainId: 11155111,
        generation: {
          id: 'l3-gen-1',
          entryPoint: ENTRY_POINT_V07,
          factory: address(1),
          implementation: address(2),
          paymaster: address(3),
          paymasterSigner: privateKeyToAccount(signerKey).address,
          permit2: address(4),
          policyFactory: address(5),
          entryPointCodeHash: pin,
          implementationCodeHash: pin,
          paymasterCodeHash: pin,
          permit2CodeHash: pin,
          policyFactoryCodeHash: pin,
        },
        policyTemplate: {
          version: 1,
          token: address(6),
          treasury: address(7),
          operator: address(8),
          guardian: address(9),
          maxPerOperation: '20',
          maxPerDay: '50',
          lifetimeBudget: '100',
          policyTtlSeconds: 30 * 86_400,
          permittedOperations: `0x${'00'.repeat(32)}`,
        },
        tokens: [{ address: address(6), runtimeCodeHash: pin, category: 'STANDARD', reviewedAt: '2026-10-19' }],
        issuance: { planTtlSeconds: 900, minActiveWindowSeconds: 3_600, confirmations: 2 },
      }),
    {
      chainId: 11155111,
      allowedTokens: [address(6)],
      bundlerUrl: 'http://127.0.0.1:4337',
      paymaster: address(3),
      paymasterSignerKey: signerKey,
      paymasterValiditySeconds: 600,
      paymasterVerificationGasLimit: 60_000n,
      minPaymasterStakeWei: 1n,
      globalDailyWei: 10n ** 18n,
      maxOpCostWei: 10n ** 16n,
      maxOpGas: 2_500_000n,
      maxPreVerificationGas: 200_000n,
      maxPriorityFeeWei: 3_000_000_000n,
    },
  )
}

const servers: { close(callback: () => void): void }[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(resolve))))
})

async function serve(router: Router): Promise<(path: string, key?: string) => Promise<Response>> {
  const app = express()
  app.use(express.json())
  app.use('/api/level3/direct', router)
  const server = app.listen(0, '127.0.0.1')
  servers.push(server)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const info = server.address()
  if (info === null || typeof info === 'string') throw new Error('server has no TCP port')
  const { port } = info
  return (path, key) =>
    fetch(`http://127.0.0.1:${port}/api/level3/direct/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(key === undefined ? {} : { 'x-internal-api-key': key }) },
      body: '{}',
    })
}

function liveRouter(): Router {
  const router = Router()
  router.post('/plan', (_req, res) => {
    res.json({ ok: true })
  })
  return router
}

describe('mountDirect4337', () => {
  it('should stay disabled without resolving anything when the flag is off, and still require the internal key', async () => {
    const resolve = vi.fn(enabledResolution)
    const log = vi.fn()
    const mount = mountDirect4337({
      flagEnabled: false,
      resolve,
      assemble: () => ({ router: liveRouter() }),
      requireInternal: requireInternalApiKey(KEY),
      log,
    })
    expect(mount.enabled).toBe(false)
    expect(resolve).not.toHaveBeenCalled()
    expect(log).not.toHaveBeenCalled()
    const post = await serve(mount.router)
    expect((await post('plan')).status).toBe(401)
    const disabled = await post('plan', KEY)
    expect(disabled.status).toBe(404)
    expect(await disabled.json()).toEqual({ error: 'LEVEL3_DIRECT4337_DISABLED' })
  })

  it('should stay disabled and log the problem codes when the flag is on but settings do not resolve', async () => {
    const log = vi.fn()
    const assemble = vi.fn(() => ({ router: liveRouter() }))
    const mount = mountDirect4337({
      flagEnabled: true,
      resolve: () => ({ enabled: false, problems: ['SHARED_PAYMASTER_MISMATCH'] }),
      assemble,
      requireInternal: requireInternalApiKey(KEY),
      log,
    })
    expect(mount.enabled).toBe(false)
    expect(assemble).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledWith({ event: 'level3-direct4337-disabled', problems: ['SHARED_PAYMASTER_MISMATCH'] })
    expect((await (await serve(mount.router))('plan', KEY)).status).toBe(404)
  })

  it('should stay disabled when assembly throws, logging a code but never the raw error text', async () => {
    const log = vi.fn()
    const mount = mountDirect4337({
      flagEnabled: true,
      resolve: enabledResolution,
      assemble: () => {
        throw new Error('connect ECONNREFUSED https://user:secret@rpc.example')
      },
      requireInternal: requireInternalApiKey(KEY),
      log,
    })
    expect(mount.enabled).toBe(false)
    expect(log).toHaveBeenCalledWith({ event: 'level3-direct4337-disabled', problems: ['ASSEMBLY_FAILED'] })
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret')
    const coded = mountDirect4337({
      flagEnabled: true,
      resolve: enabledResolution,
      assemble: () => {
        throw new Error('INTERNAL_API_KEY_TOO_SHORT')
      },
      requireInternal: requireInternalApiKey(KEY),
      log,
    })
    expect(coded.enabled).toBe(false)
    expect(log).toHaveBeenLastCalledWith({ event: 'level3-direct4337-disabled', problems: ['INTERNAL_API_KEY_TOO_SHORT'] })
  })

  it('should serve the assembled router only behind the internal key once everything resolves', async () => {
    const log = vi.fn()
    const mount = mountDirect4337({
      flagEnabled: true,
      resolve: enabledResolution,
      assemble: () => ({ router: liveRouter() }),
      requireInternal: requireInternalApiKey(KEY),
      log,
    })
    expect(mount.enabled).toBe(true)
    expect(log).toHaveBeenCalledWith({
      event: 'level3-direct4337-enabled',
      network: 'anvil-sepolia-fork',
      chainId: 11155111,
      generation: 'l3-gen-1',
    })
    const post = await serve(mount.router)
    expect((await post('plan')).status).toBe(401)
    expect((await post('plan', 'wrong-key-wrong-key-wrong')).status).toBe(401)
    const ok = await post('plan', KEY)
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ ok: true })
  })
})
