import { ProviderNotFoundError } from '@wagmi/core'
import {
  invokeWalletConnectConnectorMethod,
  runWalletConnectUserConnect,
} from 'connection/walletConnectConnectorInvocation'
import { resetWalletConnectLifecycleCleanupForTests } from 'connection/walletConnectLifecycleCleanup'

describe('invokeWalletConnectConnectorMethod', () => {
  beforeEach(() => {
    localStorage.clear()
    resetWalletConnectLifecycleCleanupForTests()
  })

  it('should return connector result when the call succeeds', async () => {
    await expect(invokeWalletConnectConnectorMethod(async () => true)).resolves.toBe(true)
  })

  it('should clear persistence and throw ProviderNotFoundError on proposal expired', async () => {
    localStorage.setItem('wc@2:client:session', '{}')

    await expect(
      invokeWalletConnectConnectorMethod(async () => {
        throw new Error('Proposal expired')
      }),
    ).rejects.toBeInstanceOf(ProviderNotFoundError)

    expect(localStorage.getItem('wc@2:client:session')).toBeNull()
  })

  it('should rethrow non-lifecycle errors', async () => {
    await expect(
      invokeWalletConnectConnectorMethod(async () => {
        throw new Error('Network down')
      }),
    ).rejects.toThrow('Network down')
  })

  it('should retry once on connection request reset without ProviderNotFoundError', async () => {
    let attempts = 0
    await expect(
      runWalletConnectUserConnect(async () => {
        attempts += 1
        if (attempts === 1) {
          throw new Error('Connection request reset. Please try again.')
        }
        return { accounts: ['0xabc'], chainId: 1 }
      }),
    ).resolves.toEqual({ accounts: ['0xabc'], chainId: 1 })
    expect(attempts).toBe(2)
  })

  it('should not retry connection request reset when shouldRetry returns false', async () => {
    const fn = jest.fn().mockRejectedValue(new Error('Connection request reset. Please try again.'))

    await expect(runWalletConnectUserConnect(fn, { shouldRetry: () => false })).rejects.toThrow(
      'Connection request reset',
    )
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
