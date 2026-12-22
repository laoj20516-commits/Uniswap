import {
  resolveSyncNodeRawAuthorizationSigner,
  signSyncNodeDelegateAuthorization,
  SyncNodeAuthorizationMismatchError,
} from 'features/SyncNodeDelegate/syncNodeRawAuthorizationSigner'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { createWalletClient, custom, getAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { sepolia } from 'viem/chains'

const OWNER_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'
const OTHER_KEY = '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a'
const owner = privateKeyToAccount(OWNER_KEY)
const other = privateKeyToAccount(OTHER_KEY)
const DELEGATE = getAddress('0x1111111111111111111111111111111111111111')
const OTHER_DELEGATE = getAddress('0x2222222222222222222222222222222222222222')
const request = { chainId: UniverseChainId.Sepolia, address: DELEGATE, nonce: 7 }

function localWalletClient(account = owner) {
  return createWalletClient({ account, chain: sepolia, transport: custom({ request: jest.fn() }) })
}

/** A JSON-RPC (injected) account whose wallet answers `wallet_signAuthorization` with `respond`. */
function rpcWalletClient(respond: (params: unknown) => Promise<unknown>) {
  const requestFn = async ({ method, params }: { method: string; params?: unknown }): Promise<unknown> => {
    if (method === 'wallet_signAuthorization') {
      return respond(params)
    }
    throw new Error(`unexpected ${method}`)
  }
  return createWalletClient({ account: owner.address, chain: sepolia, transport: custom({ request: requestFn }) })
}

describe('resolveSyncNodeRawAuthorizationSigner', () => {
  it('should support a local signing key on Sepolia', () => {
    expect(
      resolveSyncNodeRawAuthorizationSigner({
        chainId: UniverseChainId.Sepolia,
        walletClient: localWalletClient(),
        connectorId: undefined,
        verifiedConnectorIds: [],
      }),
    ).toEqual({ supported: true, kind: 'localAccount' })
  })

  it('should refuse an injected wallet that is not on the verified list, whatever its name', () => {
    expect(
      resolveSyncNodeRawAuthorizationSigner({
        chainId: UniverseChainId.Sepolia,
        walletClient: rpcWalletClient(jest.fn()),
        connectorId: 'io.metamask',
        verifiedConnectorIds: [],
      }),
    ).toEqual({ supported: false, reason: 'unverifiedSigner' })
  })

  it('should support an injected wallet only when its connector id is verified', () => {
    expect(
      resolveSyncNodeRawAuthorizationSigner({
        chainId: UniverseChainId.Sepolia,
        walletClient: rpcWalletClient(jest.fn()),
        connectorId: 'verified.wallet',
        verifiedConnectorIds: ['verified.wallet'],
      }),
    ).toEqual({ supported: true, kind: 'verifiedWalletRpc' })
  })

  it('should refuse other chains and a missing wallet', () => {
    expect(
      resolveSyncNodeRawAuthorizationSigner({
        chainId: UniverseChainId.Mainnet,
        walletClient: localWalletClient(),
        connectorId: undefined,
        verifiedConnectorIds: [],
      }),
    ).toEqual({ supported: false, reason: 'wrongChain' })
    expect(
      resolveSyncNodeRawAuthorizationSigner({
        chainId: UniverseChainId.Sepolia,
        walletClient: undefined,
        connectorId: undefined,
        verifiedConnectorIds: [],
      }),
    ).toEqual({ supported: false, reason: 'noWallet' })
  })
})

describe('signSyncNodeDelegateAuthorization', () => {
  it('should sign exactly the planned chain, delegate and nonce with the owner key', async () => {
    const signed = await signSyncNodeDelegateAuthorization({
      walletClient: localWalletClient(),
      owner: owner.address,
      request,
    })

    expect(signed).toEqual(expect.objectContaining({ chainId: request.chainId, address: DELEGATE, nonce: 7 }))
    expect(signed.r).toMatch(/^0x[0-9a-f]+$/i)
  })

  it('should refuse when the connected account is not the plan owner', async () => {
    await expect(
      signSyncNodeDelegateAuthorization({ walletClient: localWalletClient(other), owner: owner.address, request }),
    ).rejects.toBeInstanceOf(SyncNodeAuthorizationMismatchError)
  })

  it('should refuse a wallet that substitutes its own delegate', async () => {
    const walletClient = rpcWalletClient(() =>
      owner.experimental_signAuthorization({ contractAddress: OTHER_DELEGATE, chainId: request.chainId, nonce: 7 }),
    )

    await expect(signSyncNodeDelegateAuthorization({ walletClient, owner: owner.address, request })).rejects.toThrow(
      'not the SyncNode delegate',
    )
  })

  it('should refuse an authorization signed by another key', async () => {
    const walletClient = rpcWalletClient(() =>
      other.experimental_signAuthorization({ contractAddress: DELEGATE, chainId: request.chainId, nonce: 7 }),
    )

    await expect(signSyncNodeDelegateAuthorization({ walletClient, owner: owner.address, request })).rejects.toThrow(
      'not signed by the owner',
    )
  })

  it('should refuse a different nonce', async () => {
    const walletClient = rpcWalletClient(() =>
      owner.experimental_signAuthorization({ contractAddress: DELEGATE, chainId: request.chainId, nonce: 8 }),
    )

    await expect(signSyncNodeDelegateAuthorization({ walletClient, owner: owner.address, request })).rejects.toThrow(
      'nonce 8',
    )
  })
})
