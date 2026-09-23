import { describe, expect, it, beforeEach, afterEach, jest } from '@jest/globals'

describe('fundLocalAnvilWalletService', () => {
  const originalEnv = { ...process.env }
  let fetchSpy: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    process.env = { ...originalEnv }
    process.env.NODE_ENV = 'development'
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    process.env.RPC_LOCAL_NODE_URL = 'http://127.0.0.1:8545'
    process.env.REACT_APP_LOCAL_ANVIL_RPC_1 = 'http://127.0.0.1:8545'
    fetchSpy = jest.spyOn(globalThis, 'fetch')
    jest.resetModules()
  })

  afterEach(() => {
    fetchSpy.mockRestore()
    process.env = originalEnv
  })

  it('should reject when local Anvil fund route is disabled in production', async () => {
    process.env.NODE_ENV = 'production'
    const { isLocalAnvilDevFundEnabled } = await import('./fundLocalAnvilWalletService.js')
    expect(isLocalAnvilDevFundEnabled()).toBe(false)
  })

  it('should fund address when balance is below minimum', async () => {
    const address = '0xcFAb08489279A044819d8b83CAD1325114723c59'

    fetchSpy.mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { method: string }
      if (body.method === 'eth_getBalance') {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x0' }))
      }
      if (body.method === 'anvil_impersonateAccount' || body.method === 'anvil_setBalance') {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: null }))
      }
      if (body.method === 'eth_getCode' || body.method === 'eth_call') {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x' }))
      }
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x1' }))
    })

    const { fundLocalAnvilWallet } = await import('./fundLocalAnvilWalletService.js')
    const result = await fundLocalAnvilWallet(address)

    expect(result.funded).toBe(true)
    expect(result.skippedAlreadyFunded).toBe(false)
    expect(result.address).toBe(address)
    expect(
      fetchSpy.mock.calls.some(([, init]) => {
        const body = JSON.parse(String(init?.body)) as { method: string }
        return body.method === 'anvil_setBalance'
      }),
    ).toBe(true)
  })

  it('should skip anvil_setBalance when wallet already has ETH', async () => {
    const address = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'
    const existingWei = 5n * 10n ** 18n

    fetchSpy.mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { method: string }
      if (body.method === 'eth_getBalance') {
        return new Response(
          JSON.stringify({ jsonrpc: '2.0', id: 1, result: `0x${existingWei.toString(16)}` }),
        )
      }
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x' }))
    })

    const { fundLocalAnvilWallet } = await import('./fundLocalAnvilWalletService.js')
    const result = await fundLocalAnvilWallet(address)

    expect(result.funded).toBe(false)
    expect(result.skippedAlreadyFunded).toBe(true)
    expect(result.balanceWei).toBe(existingWei.toString())
    expect(
      fetchSpy.mock.calls.some(([, init]) => {
        const body = JSON.parse(String(init?.body)) as { method: string }
        return body.method === 'anvil_setBalance'
      }),
    ).toBe(false)
  })
})
