import { describe, expect, it, beforeEach } from '@jest/globals'
import {
  findPermissionedTokenInRegistry,
  getPermissionedTokenRegistry,
  resetPermissionedTokenRegistryCacheForTests,
} from '../../../services/permissionedTokensRegistry.js'
import { checkPermissions } from './checkPermissionsService.js'

describe('checkPermissionsService', () => {
  beforeEach(() => {
    resetPermissionedTokenRegistryCacheForTests()
  })

  it('should return isPermissioned true for BUIDL on mainnet', async () => {
    const response = await checkPermissions({
      chainId: 1,
      walletAddress: '0x0000000000000000000000000000000000000001',
      tokens: ['0x7712c34205737192402172409a8F7ccef8aA2AEc'],
    })

    expect(response.requestId).toBeTruthy()
    expect(response.results).toHaveLength(1)
    expect(response.results[0]?.isPermissioned).toBe(true)
    expect(response.results[0]?.token.toLowerCase()).toBe(
      '0x7712c34205737192402172409a8f7ccef8aa2aec',
    )
  })

  it('should return isPermissioned false for non-permissioned tokens', async () => {
    const response = await checkPermissions({
      chainId: 1,
      walletAddress: '0x0000000000000000000000000000000000000001',
      tokens: ['0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'],
    })

    expect(response.results[0]?.isPermissioned).toBe(false)
  })

  it('should list all permissioned tokens for chain when tokens omitted', async () => {
    const response = await checkPermissions({
      chainId: 1,
      walletAddress: '0x0000000000000000000000000000000000000001',
    })

    const registryCount = getPermissionedTokenRegistry().filter((t) => t.chainId === 1).length
    expect(response.results).toHaveLength(registryCount)
    expect(response.results.some((r) => r.isPermissioned)).toBe(true)
  })

})

describe('permissionedTokensRegistry', () => {
  beforeEach(() => {
    resetPermissionedTokenRegistryCacheForTests()
  })

  it('should expose BUIDL on mainnet from local registry file', () => {
    const entry = findPermissionedTokenInRegistry(
      1,
      '0x7712c34205737192402172409a8F7ccef8aA2AEc',
    )
    expect(entry?.symbol).toBe('BUIDL')
  })
})
