import type { WalletCheckDelegationResponseBody } from 'uniswap/src/data/tradingApi/__generated__'
import {
  buildCheckWalletDelegationInflightKey,
  coalesceInflightCheckWalletDelegation,
  resetCheckWalletDelegationInflightForTests,
} from 'uniswap/src/data/apiClients/tradingApi/checkWalletDelegationCoalesce'

const EMPTY_RESPONSE: WalletCheckDelegationResponseBody = {
  requestId: 'req-coalesce',
  delegationDetails: {},
}

describe('checkWalletDelegationCoalesce', () => {
  beforeEach(() => {
    resetCheckWalletDelegationInflightForTests()
  })

  it('should produce the same key for wallet address casing and param order variants', () => {
    const keyA = buildCheckWalletDelegationInflightKey({
      walletAddresses: ['0xAbC0000000000000000000000000000000000001'],
      chainIds: [1, 8453],
    })
    const keyB = buildCheckWalletDelegationInflightKey({
      walletAddresses: ['0xabc0000000000000000000000000000000000001'],
      chainIds: [8453, 1],
    })
    expect(keyA).toBe(keyB)
  })

  it('should run execute once for concurrent identical requests', async () => {
    let executeCount = 0
    const execute = jest.fn(async (): Promise<WalletCheckDelegationResponseBody> => {
      executeCount += 1
      await new Promise((resolve) => setTimeout(resolve, 20))
      return EMPTY_RESPONSE
    })

    const params = {
      walletAddresses: ['0xabc0000000000000000000000000000000000001'],
      chainIds: [1, 10],
    }

    const [first, second] = await Promise.all([
      coalesceInflightCheckWalletDelegation(params, execute),
      coalesceInflightCheckWalletDelegation(params, execute),
    ])

    expect(first).toBe(second)
    expect(executeCount).toBe(1)
    expect(execute).toHaveBeenCalledTimes(1)
  })

  it('should allow a new request after the in-flight promise settles', async () => {
    const execute = jest.fn(async (): Promise<WalletCheckDelegationResponseBody> => EMPTY_RESPONSE)
    const params = {
      walletAddresses: ['0xabc0000000000000000000000000000000000001'],
      chainIds: [1],
    }

    await coalesceInflightCheckWalletDelegation(params, execute)
    await coalesceInflightCheckWalletDelegation(params, execute)

    expect(execute).toHaveBeenCalledTimes(2)
  })

  it('should not coalesce requests with different chain sets', async () => {
    const execute = jest.fn(async (): Promise<WalletCheckDelegationResponseBody> => EMPTY_RESPONSE)
    const walletAddresses = ['0xabc0000000000000000000000000000000000001']

    await Promise.all([
      coalesceInflightCheckWalletDelegation({ walletAddresses, chainIds: [1] }, execute),
      coalesceInflightCheckWalletDelegation({ walletAddresses, chainIds: [10] }, execute),
    ])

    expect(execute).toHaveBeenCalledTimes(2)
  })
})
