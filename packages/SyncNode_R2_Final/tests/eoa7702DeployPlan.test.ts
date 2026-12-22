import { readFileSync } from 'node:fs'
import { getAddress, keccak256 } from 'viem'
import { describe, expect, it } from 'vitest'
import { parseEoa7702Config, type Eoa7702Config } from '../src/level3/eoa7702/eoa7702Config.js'
import {
  EOA7702_DEPLOY_MAX_COST_WEI,
  buildEoa7702FixedDeployment,
  checkEoa7702DeployFees,
  eoa7702ConfigHash,
  eoa7702DeployFeesFor,
  parseEoa7702FixedDeployment,
  serializeEoa7702FixedDeployment,
  verifyEoa7702FixedDeployment,
} from '../src/level3/eoa7702/eoa7702DeployPlan.js'
import { hashLevel3PolicyStruct } from '../src/level3/policy.js'

const CONFIG_TEXT = readFileSync('config/level3.eoa7702.sepolia.json', 'utf8')
const parsed = parseEoa7702Config(JSON.parse(CONFIG_TEXT))
if (!parsed.ok) throw new Error(parsed.problems.join(','))
const CONFIG: Eoa7702Config = parsed.config
const OWNER = getAddress('0xFe0694ccA62b46B17fdaBBF46Fd86BE2E4eFa640')
const DEPLOYER = getAddress('0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7')
const SPENDER = getAddress('0x8a73F9097727B3501DBA26D632CaF178c5dAB662')
const GWEI = 1_000_000_000n
const iso = (seconds: number) => new Date(seconds * 1000).toISOString()
const at = (isoTime: string) => BigInt(Date.parse(isoTime) / 1000)

function fixedAt(timestamp: bigint, gasEstimate = 13_459_760n) {
  return buildEoa7702FixedDeployment({
    config: CONFIG,
    configHash: eoa7702ConfigHash(CONFIG_TEXT),
    owner: OWNER,
    deployer: DEPLOYER,
    previewBlock: { number: 11_954_916n, timestamp },
    spender: SPENDER,
    gasEstimate,
    maxFeePerGas: 2n * GWEI,
    maxPriorityFeePerGas: GWEI,
  })
}

describe('fixed deployment expiration', () => {
  it.each([
    ['2026-10-20T11:00:00.000Z', '2026-11-20T00:00:00.000Z'],
    ['2026-10-20T00:00:00.000Z', '2026-11-19T00:00:00.000Z'],
    ['2026-10-20T23:59:59.000Z', '2026-11-20T00:00:00.000Z'],
    ['2026-10-21T00:00:01.000Z', '2026-11-21T00:00:00.000Z'],
  ])('should round block %s + 30 days up to the UTC day boundary %s', (block, expected) => {
    expect(iso(fixedAt(at(block)).policy.expiration)).toBe(expected)
  })

  it('should pin the policy hash and salt of the computed expiration and allow one day to deploy', () => {
    const fixed = fixedAt(at('2026-10-20T11:00:00.000Z'))
    expect(fixed.policyHash).toBe(hashLevel3PolicyStruct(fixed.policy))
    expect(fixed.policy.owner).toBe(OWNER)
    expect(fixed.deployBy).toBe(at('2026-10-21T11:00:00.000Z'))
  })
})

describe('eoa7702DeployFeesFor', () => {
  it('should pin 130% of the estimate when it fits the per-transaction cap', () => {
    expect(eoa7702DeployFeesFor({ estimate: 10_000_000n, maxFeePerGas: 2n * GWEI, maxPriorityFeePerGas: GWEI })).toEqual({
      gasLimit: 13_000_000n,
      maxFeePerGas: 2n * GWEI,
      maxPriorityFeePerGas: GWEI,
      maxCostWei: 26_000_000n * GWEI,
    })
  })

  it('should pin the cap when it still leaves at least 20% over the estimate', () => {
    const fees = eoa7702DeployFeesFor({ estimate: 13_459_760n, maxFeePerGas: 2n * GWEI, maxPriorityFeePerGas: GWEI })
    expect(fees.gasLimit).toBe(16_777_216n)
    expect(fees.maxCostWei).toBe(EOA7702_DEPLOY_MAX_COST_WEI)
    expect(fees.maxCostWei).toBe(33_554_432_000_000_000n)
  })

  it('should refuse instead of truncating when the cap leaves less than 20% over the estimate', () => {
    expect(() => eoa7702DeployFeesFor({ estimate: 14_000_000n, maxFeePerGas: 2n * GWEI, maxPriorityFeePerGas: GWEI })).toThrow('DEPLOY_GAS_ESTIMATE_OVER_LIMIT')
  })
})

describe('checkEoa7702DeployFees', () => {
  const fees = eoa7702DeployFeesFor({ estimate: 13_459_760n, maxFeePerGas: 2n * GWEI, maxPriorityFeePerGas: GWEI })
  const ok = { estimate: 13_459_760n, baseFeePerGas: 15n, balance: 10n ** 17n, fees }

  it('should allow the pinned fees at a low base fee', () => {
    expect(checkEoa7702DeployFees(ok)).toEqual([])
  })

  it.each<[string, Partial<typeof ok>, string]>([
    ['a priority fee above the max fee', { fees: { ...fees, maxPriorityFeePerGas: 3n * GWEI } }, 'DEPLOY_PRIORITY_FEE_ABOVE_MAX_FEE'],
    ['a max cost that does not equal gas limit × max fee', { fees: { ...fees, maxCostWei: 1n } }, 'DEPLOY_COST_ABOVE_CAP'],
    ['a base fee that leaves no room for the priority fee', { baseFeePerGas: GWEI + 1n }, 'DEPLOY_BASE_FEE_ABOVE_CAP'],
    ['a grown estimate', { estimate: 14_000_000n }, 'DEPLOY_GAS_ESTIMATE_OVER_LIMIT'],
  ])('should refuse %s', (_name, change, code) => {
    expect(checkEoa7702DeployFees({ ...ok, ...change })).toContain(code)
  })
})

describe('fixed deployment file', () => {
  it('should round-trip through its JSON form', () => {
    const fixed = fixedAt(at('2026-10-20T11:00:00.000Z'))
    expect(parseEoa7702FixedDeployment(JSON.parse(serializeEoa7702FixedDeployment(fixed)))).toEqual(fixed)
  })

  it('should refuse unknown fields', () => {
    const json = JSON.parse(serializeEoa7702FixedDeployment(fixedAt(at('2026-10-20T11:00:00.000Z'))))
    expect(() => parseEoa7702FixedDeployment({ ...json, gasLimitOverride: '1' })).toThrow('FIXED_DEPLOYMENT_INVALID')
  })

  it('should verify against the same config and owner within deployBy', () => {
    const fixed = fixedAt(at('2026-10-20T11:00:00.000Z'))
    expect(verifyEoa7702FixedDeployment({ fixed, config: CONFIG, configHash: eoa7702ConfigHash(CONFIG_TEXT), owner: OWNER, now: at('2026-10-20T12:00:00.000Z') })).toEqual([])
  })

  it('should refuse an edited config file, an expiration not derived from the preview block and a preview from the future', () => {
    const fixed = fixedAt(at('2026-10-20T11:00:00.000Z'))
    const edited = { ...fixed, previewBlock: { ...fixed.previewBlock, timestamp: at('2026-10-21T01:00:00.000Z') }, deployBy: at('2026-10-22T01:00:00.000Z') }
    const errors = verifyEoa7702FixedDeployment({ fixed: edited, config: CONFIG, configHash: keccak256('0x00'), owner: OWNER, now: at('2026-10-20T12:00:00.000Z') })
    expect(errors).toEqual(expect.arrayContaining(['FIXED_CONFIG_CHANGED', 'FIXED_EXPIRATION_MISMATCH', 'FIXED_PREVIEW_IN_FUTURE']))
  })
})
