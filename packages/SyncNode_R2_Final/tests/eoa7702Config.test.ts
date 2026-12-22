import { getAddress, keccak256, pad, type Address, type Hex } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { describe, expect, it } from 'vitest'
import { parseEoa7702Config, resolveEoa7702Settings, type Eoa7702EnvInput } from '../src/level3/eoa7702/eoa7702Config.js'
import {
  EIP1967_IMPLEMENTATION_SLOT,
  assertEoa7702TokenAdmitted,
  type Eoa7702AdmittedToken,
} from '../src/level3/eoa7702/tokenAdmission.js'

const SNUSD = getAddress('0x801a52e09193e533770075fe4e1F15065EA39016')
const SNUSD_CODE_HASH = '0xb5225c7af597f73bef61cc2603fdf50c229f8d285f6f61a4ae0b78123790cb8e'
const USDC = getAddress('0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238')
const signerKey = generatePrivateKey()
const PAYMASTER = getAddress('0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC')
const h = (n: number): string => `0x${n.toString(16).padStart(64, '0')}`

function snUsdEntry(overrides: Record<string, unknown> = {}) {
  return {
    address: SNUSD,
    runtimeCodeHash: SNUSD_CODE_HASH,
    approveSemantics: 'REVERTS_ON_FAILURE',
    admissionEvidence: 'test/level3/Eoa7702TokenAdmission.t.sol',
    reviewedAt: '2026-10-20',
    proxy: null,
    ...overrides,
  }
}

function config(overrides: Record<string, unknown> = {}, tokens: unknown[] = [snUsdEntry()]) {
  return {
    version: 1,
    network: 'sepolia',
    chainId: 11155111,
    generationId: 'l3-eoa7702-sepolia-2026-10-20',
    policyId: 'level3-eoa7702-sepolia',
    binding: {
      entryPoint: '0x0000000071727De22E5E9d8BAf0edAc6f37da032',
      paymaster: PAYMASTER,
      paymasterSigner: privateKeyToAccount(signerKey).address,
      permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
      delegateImplementation: '0x5A7FC11397E9a8AD41BF10bf13F22B0a63f96f6d',
      delegateCodeHash: '0x386e55cb86f9a31fdb7926ceab54847aa4542b7a0517216144a956982a21ade3',
    },
    codeHashes: { entryPoint: h(1), paymaster: h(2), permit2: h(3) },
    policyFactory: { address: '0x320699C41b8e9a03579D2E51B2768549797a87F4', codeHash: h(4) },
    tokens,
    policyTemplate: {
      version: 1,
      token: SNUSD,
      treasury: '0x428Fe41249298851dA9af51F9A54DD863Fd4731b',
      operator: '0x979e3c91D6e9B03BDD8bD269C5FD5af4E3535af6',
      guardian: '0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7',
      maxPerOperation: '1000000',
      maxPerDay: '2000000',
      lifetimeBudget: '5000000',
      policyTtlSeconds: 2_592_000,
      permittedOperations: `0x${'00'.repeat(32)}`,
    },
    issuance: { planTtlSeconds: 900, minActiveWindowSeconds: 3_600, confirmations: 2 },
    ...overrides,
  }
}

describe('parseEoa7702Config', () => {
  it('accepts snUSD admitted with REVERTS_ON_FAILURE and its evidence', () => {
    const parsed = parseEoa7702Config(config())
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.config.tokens[0]?.runtimeCodeHash).toBe(SNUSD_CODE_HASH)
  })

  it('refuses a token whose approve may return false (T3b counter-example) and the Policy that uses it', () => {
    const parsed = parseEoa7702Config(config({}, [snUsdEntry({ approveSemantics: 'RETURNS_FALSE_ON_FAILURE' })]))
    expect(parsed).toEqual({ ok: false, problems: ['TOKEN_APPROVE_SEMANTICS_UNSUPPORTED', 'POLICY_TOKEN_NOT_ADMITTED'] })
  })

  it.each<[string, Record<string, unknown>, unknown[], string]>([
    ['a token without admission evidence', {}, [snUsdEntry({ admissionEvidence: 'trust me' })], 'TOKEN_EVIDENCE_REQUIRED'],
    ['a proxy without an upgrade risk review', {}, [snUsdEntry({ proxy: { kind: 'EIP1967', implementation: USDC, implementationCodeHash: h(9), upgradeRiskReview: 'ok' } })], 'TOKEN_PROXY_REVIEW_REQUIRED'],
    ['a token listed twice', {}, [snUsdEntry(), snUsdEntry()], 'DUPLICATE_TOKEN'],
    ['a Policy token that is not admitted', { policyTemplate: { ...config().policyTemplate, token: USDC } }, [snUsdEntry()], 'POLICY_TOKEN_NOT_ADMITTED'],
    ['another chain', { chainId: 1 }, [snUsdEntry()], 'CHAIN_NOT_SEPOLIA'],
    ['an EntryPoint other than v0.7', { binding: { ...config().binding, entryPoint: '0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789' } }, [snUsdEntry()], 'ENTRYPOINT_NOT_V07'],
  ])('refuses %s', (_name, overrides, tokens, code) => {
    const parsed = parseEoa7702Config(config(overrides, tokens))
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.problems).toContain(code)
  })

  it.each<[string, unknown[]]>([
    ['a missing runtime code hash', [snUsdEntry({ runtimeCodeHash: undefined })]],
    ['a zero runtime code hash', [snUsdEntry({ runtimeCodeHash: `0x${'00'.repeat(32)}` })]],
    ['a proxy without an implementation code hash', [snUsdEntry({ proxy: { kind: 'EIP1967', implementation: USDC, upgradeRiskReview: 'reviewed: admin is a 2-of-3 Safe' } })]],
    ['no token at all', []],
  ])('refuses %s at the schema', (_name, tokens) => {
    const parsed = parseEoa7702Config(config({}, tokens))
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.problems.every((problem) => problem.startsWith('CONFIG_SCHEMA:'))).toBe(true)
  })
})

describe('resolveEoa7702Settings', () => {
  const env = (overrides: Partial<Eoa7702EnvInput> = {}): Eoa7702EnvInput => ({
    enabled: true,
    configPath: 'config/level3.eoa7702.sepolia.json',
    allowedSenders: '0xFe0694ccA62b46B17fdaBBF46Fd86BE2E4eFa640',
    dailyBudgetWei: 5n * 10n ** 15n,
    maxFeeWei: 2n * 10n ** 15n,
    ...overrides,
  })
  const shared = { chainId: 11155111, paymaster: PAYMASTER, paymasterSignerKey: signerKey, globalDailyWei: 2n * 10n ** 16n }
  const read = () => JSON.stringify(config())

  it('is off by default', () => {
    expect(resolveEoa7702Settings(env({ enabled: false }), read, shared)).toEqual({ enabled: false, problems: ['DISABLED'] })
  })

  it('enables with a consistent config, allow-list and budgets', () => {
    const resolved = resolveEoa7702Settings(env(), read, shared)
    expect(resolved.enabled).toBe(true)
    if (resolved.enabled) expect([...resolved.settings.allowedSenders]).toEqual(['0xfe0694cca62b46b17fdabbf46fd86be2e4efa640'])
  })

  it.each<[string, Partial<Eoa7702EnvInput>, Partial<typeof shared>, string]>([
    ['an empty allow-list', { allowedSenders: ' , ' }, {}, 'ALLOWED_SENDERS_REQUIRED'],
    ['an invalid allow-list entry', { allowedSenders: '0x1234' }, {}, 'ALLOWED_SENDERS_INVALID'],
    ['a budget above the shared GLOBAL cap', { dailyBudgetWei: 3n * 10n ** 16n }, {}, 'BUDGET_EXCEEDS_SHARED_GLOBAL'],
    ['a missing per-operation fee cap', { maxFeeWei: undefined }, {}, 'MAX_FEE_REQUIRED'],
    ['another shared paymaster', {}, { paymaster: getAddress('0x2222222222222222222222222222222222222222') }, 'SHARED_PAYMASTER_MISMATCH'],
    ['another paymaster signer key', {}, { paymasterSignerKey: generatePrivateKey() }, 'PAYMASTER_SIGNER_MISMATCH'],
    ['another chain', {}, { chainId: 1 }, 'CHAIN_MISMATCH'],
  ])('stays off with %s', (_name, envChange, sharedChange, code) => {
    const resolved = resolveEoa7702Settings(env(envChange), read, { ...shared, ...sharedChange })
    expect(resolved.enabled).toBe(false)
    if (!resolved.enabled) expect(resolved.problems).toContain(code)
  })

  it('stays off when the config cannot be read', () => {
    expect(resolveEoa7702Settings(env(), () => '{', shared)).toEqual({ enabled: false, problems: ['CONFIG_UNREADABLE'] })
  })
})

describe('assertEoa7702TokenAdmitted (issuance stage)', () => {
  const TOKEN_CODE: Hex = '0x6080604052'
  const IMPLEMENTATION = getAddress('0x4444444444444444444444444444444444444444')
  const IMPLEMENTATION_CODE: Hex = '0x60806040526004'
  const entry = (overrides: Partial<Eoa7702AdmittedToken> = {}): Eoa7702AdmittedToken => ({
    chainId: 11155111,
    address: SNUSD,
    runtimeCodeHash: keccak256(TOKEN_CODE),
    approveSemantics: 'REVERTS_ON_FAILURE',
    admissionEvidence: 'test/level3/Eoa7702TokenAdmission.t.sol',
    reviewedAt: '2026-10-20',
    proxy: null,
    ...overrides,
  })
  const reads = (code: Record<string, Hex>, implementationSlot?: Address) => ({
    getCode: async (address: Address) => code[address.toLowerCase()],
    getStorageAt: async (_address: Address, slot: Hex) =>
      slot === EIP1967_IMPLEMENTATION_SLOT && implementationSlot !== undefined ? pad(implementationSlot, { size: 32 }) : undefined,
  })

  it('returns the pinned runtime code hash for an admitted token', async () => {
    await expect(
      assertEoa7702TokenAdmitted({ tokens: [entry()], chainId: 11155111, token: SNUSD, reads: reads({ [SNUSD.toLowerCase()]: TOKEN_CODE }) }),
    ).resolves.toBe(keccak256(TOKEN_CODE))
  })

  it('refuses a token that is not admitted', async () => {
    await expect(
      assertEoa7702TokenAdmitted({ tokens: [entry()], chainId: 11155111, token: USDC, reads: reads({}) }),
    ).rejects.toThrow('TOKEN_NOT_ADMITTED')
  })

  it('refuses an admitted address on another chain', async () => {
    await expect(
      assertEoa7702TokenAdmitted({ tokens: [entry()], chainId: 1, token: SNUSD, reads: reads({ [SNUSD.toLowerCase()]: TOKEN_CODE }) }),
    ).rejects.toThrow('TOKEN_NOT_ADMITTED')
  })

  it('refuses a token whose code changed since admission', async () => {
    await expect(
      assertEoa7702TokenAdmitted({ tokens: [entry()], chainId: 11155111, token: SNUSD, reads: reads({ [SNUSD.toLowerCase()]: '0x6080' }) }),
    ).rejects.toThrow('TOKEN_CODE_MISMATCH')
  })

  const proxyEntry = () =>
    entry({ proxy: { kind: 'EIP1967', implementation: IMPLEMENTATION, implementationCodeHash: keccak256(IMPLEMENTATION_CODE), upgradeRiskReview: 'reviewed: upgrades require a 2-of-3 Safe' } })

  it('accepts a proxy only with the reviewed implementation and code', async () => {
    const code = { [SNUSD.toLowerCase()]: TOKEN_CODE, [IMPLEMENTATION.toLowerCase()]: IMPLEMENTATION_CODE }
    await expect(
      assertEoa7702TokenAdmitted({ tokens: [proxyEntry()], chainId: 11155111, token: SNUSD, reads: reads(code, IMPLEMENTATION) }),
    ).resolves.toBe(keccak256(TOKEN_CODE))
  })

  it('refuses a proxy upgraded to another implementation', async () => {
    const other = getAddress('0x5555555555555555555555555555555555555555')
    const code = { [SNUSD.toLowerCase()]: TOKEN_CODE, [other.toLowerCase()]: IMPLEMENTATION_CODE }
    await expect(
      assertEoa7702TokenAdmitted({ tokens: [proxyEntry()], chainId: 11155111, token: SNUSD, reads: reads(code, other) }),
    ).rejects.toThrow('TOKEN_PROXY_IMPLEMENTATION_CHANGED')
  })

  it('refuses a proxy whose implementation code changed', async () => {
    const code = { [SNUSD.toLowerCase()]: TOKEN_CODE, [IMPLEMENTATION.toLowerCase()]: '0x6080' as Hex }
    await expect(
      assertEoa7702TokenAdmitted({ tokens: [proxyEntry()], chainId: 11155111, token: SNUSD, reads: reads(code, IMPLEMENTATION) }),
    ).rejects.toThrow('TOKEN_IMPLEMENTATION_CODE_MISMATCH')
  })
})
