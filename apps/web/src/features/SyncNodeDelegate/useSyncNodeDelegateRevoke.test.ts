import { createPullAuthorization } from 'features/SyncNodeDelegate/syncNodeDelegate.fixtures'
import { submitSyncNodeDelegateRevoke } from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import {
  syncNodeDelegateRevokeTypedData,
  useSyncNodeDelegateRevoke,
} from 'features/SyncNodeDelegate/useSyncNodeDelegateRevoke'
import { act, renderHook } from 'test-utils/renderHookUnit'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { createWalletClient, custom, verifyTypedData, type WalletClient } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { sepolia } from 'viem/chains'

jest.mock('features/SyncNodeDelegate/syncNodeDelegateApi', () => ({
  ...jest.requireActual('features/SyncNodeDelegate/syncNodeDelegateApi'),
  submitSyncNodeDelegateRevoke: jest.fn(),
}))

const mockSubmitRevoke = jest.mocked(submitSyncNodeDelegateRevoke)
const owner = privateKeyToAccount('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d')
const { token, spender } = createPullAuthorization()
const HASH = `0x${'cd'.repeat(32)}` as const

function renderRevoke(walletClient: WalletClient) {
  return renderHook(
    () => useSyncNodeDelegateRevoke({ owner: owner.address, chainId: UniverseChainId.Sepolia, walletClient }),
    { strictMode: false },
  )
}

const localWalletClient = createWalletClient({ account: owner, chain: sepolia, transport: custom({ request: jest.fn() }) })

describe('useSyncNodeDelegateRevoke', () => {
  afterEach(() => {
    jest.resetAllMocks()
  })

  it('should sign Revoke for the owner-address domain and relay it', async () => {
    mockSubmitRevoke.mockResolvedValue({ status: 'CONFIRMED', hash: HASH })
    const { result } = renderRevoke(localWalletClient)

    await act(async () => {
      await result.current.revoke({ token, spender })
    })

    expect(mockSubmitRevoke).toHaveBeenCalledTimes(1)
    const [{ deadline, signature }] = mockSubmitRevoke.mock.calls[0]
    const valid = await verifyTypedData({
      address: owner.address,
      signature,
      ...syncNodeDelegateRevokeTypedData({
        owner: owner.address,
        token,
        spender,
        chainId: UniverseChainId.Sepolia,
        deadline,
      }),
    })
    expect(valid).toBe(true)
    expect(result.current.state).toEqual({ kind: 'revoked', hash: HASH })
  })

  it('should report a pending revocation when the outcome is unknown', async () => {
    mockSubmitRevoke.mockResolvedValue({ status: 'UNKNOWN', error: 'timeout' })
    const { result } = renderRevoke(localWalletClient)

    await act(async () => {
      await result.current.revoke({ token, spender })
    })

    expect(result.current.state).toEqual({ kind: 'pending' })
  })

  it('should submit nothing when the user rejects the signature', async () => {
    const rejectingClient = createWalletClient({
      account: owner.address,
      chain: sepolia,
      transport: custom({
        request: async () => {
          throw Object.assign(new Error('User rejected the request.'), { code: 4001 })
        },
      }),
    })
    const { result } = renderRevoke(rejectingClient)

    await act(async () => {
      await result.current.revoke({ token, spender })
    })

    expect(mockSubmitRevoke).not.toHaveBeenCalled()
    expect(result.current.state).toEqual({ kind: 'idle' })
  })
})
