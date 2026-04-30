import { buildEmbeddedWalletAccountAddresses } from 'state/embeddedWallet/embeddedWalletAccountList'
import { parseChainIdInput } from 'state/embeddedWallet/parseChainIdInput'
import type { EmbeddedWalletState } from 'state/embeddedWallet/store'
import { normalizeEmbeddedWalletPersistedState } from 'state/embeddedWallet/store'

describe('parseChainIdInput', () => {
  it('should return null for null, undefined, empty string, and non-numeric types', () => {
    expect(parseChainIdInput(null)).toBeNull()
    expect(parseChainIdInput(undefined)).toBeNull()
    expect(parseChainIdInput('')).toBeNull()
    expect(parseChainIdInput('   ')).toBeNull()
    expect(parseChainIdInput({})).toBeNull()
    expect(parseChainIdInput([])).toBeNull()
  })

  it('should parse decimal numbers and bigints', () => {
    expect(parseChainIdInput(1)).toBe(1)
    expect(parseChainIdInput(137)).toBe(137)
    expect(parseChainIdInput(0n)).toBe(0)
    expect(parseChainIdInput(42161n)).toBe(42161)
  })

  it('should return null for non-finite numbers', () => {
    expect(parseChainIdInput(Number.NaN)).toBeNull()
    expect(parseChainIdInput(Number.POSITIVE_INFINITY)).toBeNull()
  })

  it('should return null for non-integer or negative numbers', () => {
    expect(parseChainIdInput(1.5)).toBeNull()
    expect(parseChainIdInput(-1)).toBeNull()
  })

  it('should return null when bigint is out of safe integer range', () => {
    expect(parseChainIdInput(BigInt(Number.MAX_SAFE_INTEGER) + 1n)).toBeNull()
    expect(parseChainIdInput(-1n)).toBeNull()
  })

  it('should parse hex and decimal strings', () => {
    expect(parseChainIdInput('0x1')).toBe(1)
    expect(parseChainIdInput('0x89')).toBe(137)
    expect(parseChainIdInput('0xA4B1')).toBe(42161)
    expect(parseChainIdInput('42161')).toBe(42161)
    expect(parseChainIdInput('  10  ')).toBe(10)
  })

  it('should reject invalid decimal strings', () => {
    expect(parseChainIdInput('not-a-number')).toBeNull()
    expect(parseChainIdInput('42161foo')).toBeNull()
    expect(parseChainIdInput('1e2')).toBeNull()
    expect(parseChainIdInput('-5')).toBeNull()
  })
})

describe('buildEmbeddedWalletAccountAddresses', () => {
  it('should put primary first and drop invalid entries', () => {
    expect(buildEmbeddedWalletAccountAddresses('0xPrimary', ['0xLinked', 'bad', ''])).toEqual([
      '0xPrimary',
      '0xLinked',
    ])
  })

  it('should de-duplicate case-insensitively keeping first occurrence', () => {
    expect(
      buildEmbeddedWalletAccountAddresses('0xAAA0000000000000000000000000000000000001', [
        '0xaaa0000000000000000000000000000000000001',
        '0xBBB0000000000000000000000000000000000002',
      ]),
    ).toEqual([
      '0xAAA0000000000000000000000000000000000001',
      '0xBBB0000000000000000000000000000000000002',
    ])
  })

  it('should return empty array when no valid addresses', () => {
    expect(buildEmbeddedWalletAccountAddresses(null, [])).toEqual([])
    expect(buildEmbeddedWalletAccountAddresses(null, undefined)).toEqual([])
  })
})

describe('normalizeEmbeddedWalletPersistedState', () => {
  it('should default linkedWalletAddresses to filtered array when missing or invalid', () => {
    const minimal: Partial<EmbeddedWalletState> = {
      walletAddress: '0xabc',
      chainId: 1,
      isConnected: true,
    }
    expect(normalizeEmbeddedWalletPersistedState(minimal)).toEqual(
      expect.objectContaining({
        walletAddress: '0xabc',
        linkedWalletAddresses: [],
        chainId: 1,
        isConnected: true,
      }),
    )
    expect(
      normalizeEmbeddedWalletPersistedState({
        ...minimal,
        linkedWalletAddresses: 'nope' as unknown as string[],
      }),
    ).toEqual(expect.objectContaining({ linkedWalletAddresses: [] }))
  })

  it('should keep only 0x-prefixed linked addresses', () => {
    const out = normalizeEmbeddedWalletPersistedState({
      walletAddress: '0x111',
      linkedWalletAddresses: ['0x222', '0x333', 'nothex', '0x444'],
      chainId: null,
      isConnected: false,
    })
    expect(out.linkedWalletAddresses).toEqual(['0x222', '0x333', '0x444'])
  })
})
