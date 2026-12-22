import { describe, expect, it } from '@jest/globals'
import {
  getNPMAddress,
  getV2RouterAddress,
  getV3MigratorAddress,
  getV4PermissionedHooksAddress,
  getV4PositionManagerAddress,
  getV4PositionManagerAddresses,
  isPermissionedV4HooksAddress,
} from './lpServiceConfig.js'

describe('lpServiceConfig permissioned v4', () => {
  const MAINNET_HOOK = '0x499a724Ab630549f14C995EC41a8E04fA3fd28c0'
  const MAINNET_PERM_PM = '0x63Bd7e5D4EcfAA74d82AE1dE98F476C935a81973'
  const MAINNET_PM = '0xbD216513d74C8cf14cf4747E6AaA6420FF64ee9e'

  it('should route create/increase to PermissionedPositionManager when hooks match', () => {
    expect(getV4PositionManagerAddress(1, MAINNET_HOOK)?.toLowerCase()).toBe(MAINNET_PERM_PM.toLowerCase())
    expect(getV4PositionManagerAddress(1, MAINNET_HOOK.toLowerCase())?.toLowerCase()).toBe(
      MAINNET_PERM_PM.toLowerCase(),
    )
  })

  it('should keep the standard PositionManager for unhooked pools', () => {
    expect(getV4PositionManagerAddress(1)?.toLowerCase()).toBe(MAINNET_PM.toLowerCase())
    expect(getV4PositionManagerAddress(1, '0x0000000000000000000000000000000000000000')?.toLowerCase()).toBe(
      MAINNET_PM.toLowerCase(),
    )
  })

  it('should enumerate both managers on mainnet', () => {
    const addresses = getV4PositionManagerAddresses(1).map((address) => address.toLowerCase())
    expect(addresses).toContain(MAINNET_PM.toLowerCase())
    expect(addresses).toContain(MAINNET_PERM_PM.toLowerCase())
  })

  it('should expose official PermissionedHooks on mainnet and sepolia', () => {
    expect(getV4PermissionedHooksAddress(1)?.toLowerCase()).toBe(MAINNET_HOOK.toLowerCase())
    expect(isPermissionedV4HooksAddress(1, MAINNET_HOOK)).toBe(true)
    expect(getV4PermissionedHooksAddress(11155111)).toBe('0x51247E2291d290d17C08813A175AC86465EdE8c0')
  })
})

describe('lpServiceConfig Monad mainnet (143)', () => {
  const MONAD = 143

  it('should resolve V3 NPM, V2 router, V3 migrator, and V4 PositionManager', () => {
    expect(getNPMAddress(MONAD)?.toLowerCase()).toBe('0x7197e214c0b767cfb76fb734ab638e2c192f4e53')
    expect(getV2RouterAddress(MONAD)?.toLowerCase()).toBe('0x4b2ab38dbf28d31d467aa8993f6c2585981d6804')
    expect(getV3MigratorAddress(MONAD)?.toLowerCase()).toBe('0x7078c4537c04c2b2e52ddba06074dbdacf23ca15')
    expect(getV4PositionManagerAddress(MONAD)?.toLowerCase()).toBe('0x5b7ec4a94ff9bedb700fb82ab09d5846972f4016')
  })
})
