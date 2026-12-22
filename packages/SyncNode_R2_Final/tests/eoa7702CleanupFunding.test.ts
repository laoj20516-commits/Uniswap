import { keccak256, type Hex } from 'viem'
import { describe, expect, it, vi } from 'vitest'
import type { Eoa7702CleanupWorld } from '../src/level3/eoa7702/eoa7702Cleanup.js'
import { runEoa7702CleanupFunding, type Eoa7702FundingAttempt, type Eoa7702FundingDeps, type Eoa7702FundingReceipt } from '../src/level3/eoa7702/eoa7702CleanupFunding.js'
import { CLEANUP_FUNDER, OWNER, SEPOLIA, cleanupWorld } from './eoa7702Fixtures.js'

const SIGNED: Hex = '0x02f8730183aa36a7'
const TX_HASH = keccak256(SIGNED)
const RECEIPT: Eoa7702FundingReceipt = { status: 'success', blockNumber: 11_965_700n, gasUsed: 24_400n, effectiveGasPrice: 1_000_000_014n }
const input = { chainId: SEPOLIA, owner: OWNER, funder: CLEANUP_FUNDER }

function harness(overrides: { world?: Eoa7702CleanupWorld; attempt?: Eoa7702FundingAttempt; send?: () => Promise<Hex>; receipt?: Eoa7702FundingReceipt | null } = {}) {
  const order: string[] = []
  let saved: Eoa7702FundingAttempt | null = overrides.attempt ?? null
  const deps = {
    readWorld: vi.fn(async () => overrides.world ?? cleanupWorld()),
    loadAttempt: vi.fn(async () => saved),
    saveAttempt: vi.fn(async (attempt: Eoa7702FundingAttempt) => {
      if (saved !== null) throw new Error('EEXIST')
      order.push('save')
      saved = attempt
    }),
    sign: vi.fn(async () => (order.push('sign'), SIGNED)),
    sendRaw: vi.fn(async () => (order.push('send'), overrides.send ? overrides.send() : TX_HASH)),
    waitForReceipt: vi.fn(async () => (overrides.receipt === undefined ? RECEIPT : overrides.receipt)),
    receipt: vi.fn(async () => RECEIPT),
    now: () => new Date('2026-10-21T23:30:00Z'),
    log: vi.fn(),
  } satisfies Eoa7702FundingDeps
  return { deps, order, saved: () => saved }
}

describe('runEoa7702CleanupFunding', () => {
  it('should only check by default: nothing is signed, recorded or sent', async () => {
    const { deps } = harness()
    const result = await runEoa7702CleanupFunding({ ...input, broadcast: false }, deps)
    expect(result).toMatchObject({ status: 'CHECKED', ready: true, errors: [] })
    if (result.status === 'CHECKED') expect(result.transaction).toMatchObject({ nonce: 178, gas: 40_000n, value: 1_000_000_000_000_000n, data: '0x' })
    expect(deps.sign).not.toHaveBeenCalled()
    expect(deps.saveAttempt).not.toHaveBeenCalled()
    expect(deps.sendRaw).not.toHaveBeenCalled()
  })

  it('should report a check-only failure without sending', async () => {
    const { deps } = harness({ world: cleanupWorld((w) => void (w.funding.gasEstimate = 40_000n)) })
    const result = await runEoa7702CleanupFunding({ ...input, broadcast: false }, deps)
    expect(result).toMatchObject({ status: 'CHECKED', ready: false, errors: ['CLEANUP_FUNDING_GAS_ESTIMATE_ABOVE_LIMIT'] })
  })

  it('should record the signed hash before sending, send once and confirm', async () => {
    const { deps, order, saved } = harness()
    const result = await runEoa7702CleanupFunding({ ...input, broadcast: true, nonce: 178 }, deps)
    expect(result).toEqual({ status: 'CONFIRMED', txHash: TX_HASH, receipt: RECEIPT })
    expect(order).toEqual(['sign', 'save', 'send'])
    expect(saved()).toMatchObject({ txHash: TX_HASH, nonce: 178, gas: '40000', value: '1000000000000000', maxFeePerGas: '3000000000' })
    expect(deps.sendRaw).toHaveBeenCalledTimes(1)
  })

  it.each<[string, Partial<Parameters<typeof runEoa7702CleanupFunding>[0]>, Eoa7702CleanupWorld | undefined, string]>([
    ['without a fixed nonce', {}, undefined, 'CLEANUP_FUNDING_NONCE_REQUIRED'],
    ['with a nonce other than latest', { nonce: 177 }, undefined, 'CLEANUP_FUNDING_NONCE_MISMATCH'],
    ['with a pending funder transaction', { nonce: 178 }, cleanupWorld((w) => void (w.funder.noncePending = 179)), 'CLEANUP_FUNDER_PENDING_TX'],
    ['when the delegated receipt does not simulate', { nonce: 178 }, cleanupWorld((w) => void (w.funding = { simulated: false, gasEstimate: null })), 'CLEANUP_FUNDING_SIMULATION_FAILED'],
    ['when the estimate leaves too little headroom', { nonce: 178 }, cleanupWorld((w) => void (w.funding.gasEstimate = 32_001n)), 'CLEANUP_FUNDING_GAS_ESTIMATE_ABOVE_LIMIT'],
    ['when the base fee is above the cap', { nonce: 178 }, cleanupWorld((w) => void (w.baseFeePerGas = 2_500_000_000n)), 'CLEANUP_BASE_FEE_ABOVE_CAP'],
  ])('should refuse to broadcast %s', async (_name, change, world, code) => {
    const { deps } = harness(world === undefined ? {} : { world })
    const result = await runEoa7702CleanupFunding({ ...input, broadcast: true, ...change }, deps)
    expect(result.status).toBe('REFUSED')
    if (result.status === 'REFUSED') expect(result.errors).toContain(code)
    expect(deps.sign).not.toHaveBeenCalled()
    expect(deps.saveAttempt).not.toHaveBeenCalled()
    expect(deps.sendRaw).not.toHaveBeenCalled()
  })

  it.each<[string, Parameters<typeof harness>[0], string]>([
    ['the send throws', { send: async () => Promise.reject(new Error('timeout')) }, 'SEND_FAILED'],
    ['the node returns another hash', { send: async () => keccak256('0x01') }, 'SEND_HASH_MISMATCH'],
    ['no receipt arrives in time', { receipt: null }, 'RECEIPT_TIMEOUT'],
  ])('should return UNKNOWN without retrying when %s', async (_name, overrides, reason) => {
    const { deps, saved } = harness(overrides)
    const result = await runEoa7702CleanupFunding({ ...input, broadcast: true, nonce: 178 }, deps)
    expect(result).toEqual({ status: 'UNKNOWN', txHash: TX_HASH, reason })
    expect(deps.sendRaw).toHaveBeenCalledTimes(1)
    expect(saved()?.txHash).toBe(TX_HASH)
  })

  it('should only look up a recorded attempt on chain and never send again', async () => {
    const attempt: Eoa7702FundingAttempt = {
      txHash: TX_HASH,
      chainId: SEPOLIA,
      from: CLEANUP_FUNDER,
      to: OWNER,
      value: '1000000000000000',
      gas: '40000',
      maxFeePerGas: '3000000000',
      maxPriorityFeePerGas: '1000000000',
      nonce: 178,
      signedAt: '2026-10-21T23:30:00.000Z',
    }
    const { deps } = harness({ attempt })
    const result = await runEoa7702CleanupFunding({ ...input, broadcast: true, nonce: 178 }, deps)
    expect(result).toEqual({ status: 'EXISTING_ATTEMPT', attempt, receipt: RECEIPT })
    expect(deps.readWorld).not.toHaveBeenCalled()
    expect(deps.sign).not.toHaveBeenCalled()
    expect(deps.sendRaw).not.toHaveBeenCalled()
  })

  it('should not send when the attempt cannot be recorded', async () => {
    const { deps } = harness()
    deps.saveAttempt.mockRejectedValueOnce(new Error('EEXIST'))
    await expect(runEoa7702CleanupFunding({ ...input, broadcast: true, nonce: 178 }, deps)).rejects.toThrow('EEXIST')
    expect(deps.sendRaw).not.toHaveBeenCalled()
  })
})
