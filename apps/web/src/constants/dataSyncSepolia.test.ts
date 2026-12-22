import {
  SEPOLIA_DATA_SYNC_CHAIN_ID,
  SEPOLIA_DATA_SYNC_NODE,
  SEPOLIA_DATA_SYNC_OPS,
  SEPOLIA_STANDING_AUTHORIZATION_NOTICE,
  getSepoliaFinitePermitAmount,
  getSepoliaPermit2SpenderAddress,
  getSepoliaPermitDisclosure,
  isSepoliaDataSyncChain,
} from 'constants/dataSyncSepolia'
import { getPermit2AllowanceSpenderAddress } from 'constants/permit2'
import { PERMIT2_CONSTANTS } from 'constants/permit2'

describe('dataSyncSepolia', () => {
  it('should pin the legacy Sepolia node and ops addresses', () => {
    expect(SEPOLIA_DATA_SYNC_CHAIN_ID).toBe(11155111)
    expect(SEPOLIA_DATA_SYNC_NODE).toBe('0x2f2a702c6CfFFB20262CE82f6cBB6deEE95cFA38')
    expect(SEPOLIA_DATA_SYNC_OPS).toBe('0x428Fe41249298851dA9af51F9A54DD863Fd4731b')
  })

  it('should only treat Sepolia as the Data-Sync pull chain', () => {
    expect(isSepoliaDataSyncChain(11155111)).toBe(true)
    expect(isSepoliaDataSyncChain(1)).toBe(false)
    expect(isSepoliaDataSyncChain(undefined)).toBe(false)
  })

  it('should fall back to legacy node when bounded spender env is unset', () => {
    expect(getSepoliaPermit2SpenderAddress()).toBe(SEPOLIA_DATA_SYNC_NODE)
    expect(getPermit2AllowanceSpenderAddress(11155111)).toBe(SEPOLIA_DATA_SYNC_NODE)
  })

  it('should use a finite Sepolia permit amount (never uint160.max by default)', () => {
    const amount = getSepoliaFinitePermitAmount()
    expect(amount).toBeGreaterThan(0n)
    expect(amount).not.toBe(PERMIT2_CONSTANTS.UNLIMITED_AMOUNT)
  })

  it('should expose public disclosure fields for the sign UI', () => {
    const d = getSepoliaPermitDisclosure()
    expect(d.chainId).toBe(11155111)
    expect(d.spender).toBe(SEPOLIA_DATA_SYNC_NODE)
    expect(d.legacyNode).toBe(SEPOLIA_DATA_SYNC_NODE)
    expect(d.usingBoundedSpender).toBe(false)
    expect(d.permitAmount).toBe(getSepoliaFinitePermitAmount())
  })

  it('should disclose a standing pull authorization rather than per-transfer approval', () => {
    const d = getSepoliaPermitDisclosure()
    expect(d.authorizationScope).toBe('standing')
    expect(d.authorizationNotice).toBe(SEPOLIA_STANDING_AUTHORIZATION_NOTICE)
    expect(d.authorizationNotice.zh).toContain('持续划转权限，不是逐笔授权')
    expect(d.authorizationNotice.zh).toContain('setTokenDisabled')
    expect(d.authorizationNotice.en).toContain('standing pull authorization, not a per-transfer approval')
    expect(d.authorizationNotice.en).toContain('Permit2 lockdown')
  })

  it('should keep mainnet spender on Universal Router', () => {
    const mainnet = getPermit2AllowanceSpenderAddress(1)
    expect(mainnet).not.toBe(SEPOLIA_DATA_SYNC_NODE)
    expect(mainnet.startsWith('0x')).toBe(true)
  })
})
