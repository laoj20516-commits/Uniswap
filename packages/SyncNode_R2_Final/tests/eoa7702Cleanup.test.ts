import { decodeFunctionData, getAddress, parseAbi } from 'viem'
import { describe, expect, it } from 'vitest'
import {
  EOA7702_CLEANUP_FUNDING,
  EOA7702_CLEANUP_FUNDING_FEE_CAP_WEI,
  EOA7702_CLEANUP_FUNDING_MAX_ESTIMATE,
  EOA7702_CLEANUP_FUNDING_MAX_TOTAL_WEI,
  buildEoa7702CleanupFundingTransaction,
  checkEoa7702CleanupFunding,
  checkEoa7702CleanupPreSend,
  eoa7702CleanupCalls,
  type Eoa7702CleanupWorld,
} from '../src/level3/eoa7702/eoa7702Cleanup.js'
import { CLEANUP_FUNDER as FUNDER, OWNER, PERMIT2, SEPOLIA, TOKEN, cleanupWorld } from './eoa7702Fixtures.js'

const V1 = getAddress('0x8a73F9097727B3501DBA26D632CaF178c5dAB662')
const V2 = getAddress('0xD2FB33fEFF42f2802D9f9841F30199a9443Ade29')
const expected = { chainId: SEPOLIA, owner: OWNER, funder: FUNDER }

describe('eoa7702CleanupCalls', () => {
  it('should revoke the target Policy and lock down only (token, target) on Permit2', () => {
    const [revoke, lockdown] = eoa7702CleanupCalls({ spender: V1, token: TOKEN, permit2: PERMIT2 })
    expect(revoke).toEqual({ label: 'REVOKE_POLICY', to: V1, value: 0n, data: '0xb6549f75' })
    expect(lockdown?.to).toBe(PERMIT2)
    expect(lockdown?.data.slice(0, 10)).toBe('0xcc53287f')
    const decoded = decodeFunctionData({ abi: parseAbi(['function lockdown((address token, address spender)[] approvals)']), data: lockdown!.data })
    expect(decoded.args[0]).toEqual([{ token: TOKEN, spender: V1 }])
  })

  it('should never touch the shared ERC-20 allowance or the successor', () => {
    const calls = eoa7702CleanupCalls({ spender: V1, token: TOKEN, permit2: PERMIT2 })
    expect(calls.map((call) => call.to)).not.toContain(TOKEN)
    for (const call of calls) expect(call.data.toLowerCase()).not.toContain(V2.slice(2).toLowerCase())
  })
})

describe('buildEoa7702CleanupFundingTransaction', () => {
  it('should fix amount, empty calldata, gas limit and fees, taking only the nonce from the caller', () => {
    expect(buildEoa7702CleanupFundingTransaction({ chainId: SEPOLIA, funder: FUNDER, owner: OWNER, nonce: 178 })).toEqual({
      chainId: SEPOLIA,
      from: FUNDER,
      to: OWNER,
      value: 1_000_000_000_000_000n,
      data: '0x',
      gas: 40_000n,
      maxFeePerGas: 3_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n,
      nonce: 178,
    })
  })

  it('should size the gas limit above a delegated receipt, not a plain 21,000-gas transfer', () => {
    expect(EOA7702_CLEANUP_FUNDING.gas).toBeGreaterThan(21_000n)
    expect(EOA7702_CLEANUP_FUNDING_MAX_ESTIMATE).toBe(32_000n)
    expect(EOA7702_CLEANUP_FUNDING_FEE_CAP_WEI).toBe(120_000_000_000_000n)
    expect(EOA7702_CLEANUP_FUNDING_MAX_TOTAL_WEI).toBe(1_120_000_000_000_000n)
  })
})

describe('checkEoa7702CleanupFunding', () => {
  it('should pass on the expected pre-funding state', () => {
    expect(checkEoa7702CleanupFunding(cleanupWorld(), expected)).toEqual([])
  })

  it('should accept an estimate exactly at the headroom limit', () => {
    expect(checkEoa7702CleanupFunding(cleanupWorld((w) => void (w.funding.gasEstimate = 32_000n)), expected)).toEqual([])
  })

  it.each<[string, (w: Eoa7702CleanupWorld) => void, string]>([
    ['another chain', (w) => void (w.chainId = 1), 'CLEANUP_CHAIN_MISMATCH'],
    ['another funder than the signing key', (w) => void (w.funder.address = OWNER), 'CLEANUP_FUNDER_MISMATCH'],
    ['an owner already holding ETH', (w) => void (w.owner.balance = 1n), 'CLEANUP_OWNER_BALANCE_NONZERO'],
    ['an owner with an EntryPoint deposit the wallet could spend', (w) => void (w.owner.entryPointDeposit = 1n), 'CLEANUP_OWNER_DEPOSIT_NONZERO'],
    ['an owner not delegated to the configured implementation', (w) => void (w.owner.delegatedToConfiguredImplementation = false), 'CLEANUP_OWNER_NOT_DELEGATED'],
    ['a target owned by someone else', (w) => void (w.target.policyOwner = FUNDER), 'CLEANUP_TARGET_OWNER_MISMATCH'],
    ['a target already revoked', (w) => void (w.target.revoked = true), 'CLEANUP_TARGET_ALREADY_REVOKED'],
    ['a paused successor', (w) => void (w.successor.paused = true), 'CLEANUP_SUCCESSOR_NOT_ACTIVE'],
    ['a failing revoke simulation', (w) => void (w.simulations.REVOKE_POLICY = false), 'CLEANUP_SIMULATION_FAILED:REVOKE_POLICY'],
    ['a failing lockdown simulation', (w) => void (w.simulations.PERMIT2_LOCKDOWN = false), 'CLEANUP_SIMULATION_FAILED:PERMIT2_LOCKDOWN'],
    ['a delegated receipt that does not simulate', (w) => void (w.funding = { simulated: false, gasEstimate: null }), 'CLEANUP_FUNDING_SIMULATION_FAILED'],
    ['a funding estimate above the headroom limit', (w) => void (w.funding.gasEstimate = 32_001n), 'CLEANUP_FUNDING_GAS_ESTIMATE_ABOVE_LIMIT'],
    ['a funder with a pending transaction', (w) => void (w.funder.noncePending = 179), 'CLEANUP_FUNDER_PENDING_TX'],
    ['a funder short of the maximum total', (w) => void (w.funder.balance = EOA7702_CLEANUP_FUNDING_MAX_TOTAL_WEI - 1n), 'CLEANUP_FUNDER_BALANCE_LOW'],
    ['a base fee above the cap', (w) => void (w.baseFeePerGas = 2_000_000_001n), 'CLEANUP_BASE_FEE_ABOVE_CAP'],
  ])('should refuse %s', (_name, change, code) => {
    expect(checkEoa7702CleanupFunding(cleanupWorld(change), expected)).toContain(code)
  })
})

describe('checkEoa7702CleanupPreSend', () => {
  const funded = (change: (w: Eoa7702CleanupWorld) => void = () => {}) =>
    cleanupWorld((w) => {
      w.owner.balance = EOA7702_CLEANUP_FUNDING.amountWei
      change(w)
    })

  it('should pass only when the owner holds exactly the funded amount and no deposit', () => {
    expect(checkEoa7702CleanupPreSend(funded())).toEqual([])
    expect(checkEoa7702CleanupPreSend(funded((w) => void (w.owner.balance += 1n)))).toEqual(['CLEANUP_OWNER_BALANCE_UNEXPECTED'])
    expect(checkEoa7702CleanupPreSend(cleanupWorld())).toEqual(['CLEANUP_OWNER_BALANCE_UNEXPECTED'])
    expect(checkEoa7702CleanupPreSend(funded((w) => void (w.owner.entryPointDeposit = 1n)))).toEqual(['CLEANUP_OWNER_DEPOSIT_NONZERO'])
  })

  it('should refuse when the target was revoked meanwhile', () => {
    expect(checkEoa7702CleanupPreSend(funded((w) => void (w.target.revoked = true)))).toEqual(['CLEANUP_TARGET_ALREADY_REVOKED'])
  })
})
