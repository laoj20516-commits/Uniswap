import { UNISWAP_DELEGATION_ADDRESS } from 'uniswap/src/constants/addresses'
import { OFFICIAL_CALIBUR_DELEGATION_ADDRESS } from 'uniswap/src/constants/caliburDeployments'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  isLocalSignAuthorizationAccount,
  normalizeSignedAuthorization,
  signDelegateAuthorization,
} from 'uniswap/src/features/smartWallet/eip7702/authorization'
import { toViemSignedAuthorization } from 'uniswap/src/features/smartWallet/eip7702/toViemSignedAuthorization'
import {
  createTestJsonRpcWalletClient,
  createTestJsonRpcWalletClientWithoutRequest,
  createTestLocalWalletClient,
} from 'uniswap/src/features/smartWallet/eip7702/walletClientTestDoubles'
const DELEGATION = OFFICIAL_CALIBUR_DELEGATION_ADDRESS
const EOA = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f' as const

describe('signDelegateAuthorization', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should use wallet_signAuthorization for JSON-RPC accounts without prepareAuthorization', async () => {
    const request = jest.fn().mockResolvedValueOnce('0x5').mockResolvedValueOnce({
      chainId: UniverseChainId.Mainnet,
      address: DELEGATION,
      contractAddress: DELEGATION,
      nonce: 5,
      r: '0x11',
      s: '0x22',
      yParity: 1,
    })

    const walletClient = createTestJsonRpcWalletClient(EOA, request)
    const result = await signDelegateAuthorization({
      walletClient,
      chainId: UniverseChainId.Mainnet,
      contractAddress: DELEGATION,
    })

    expect(request).toHaveBeenNthCalledWith(1, {
      method: 'eth_getTransactionCount',
      params: [EOA, 'pending'],
    })
    expect(request).toHaveBeenNthCalledWith(2, {
      method: 'wallet_signAuthorization',
      params: [
        {
          chainId: UniverseChainId.Mainnet,
          address: DELEGATION,
          contractAddress: DELEGATION,
          nonce: 5,
        },
      ],
    })
    expect(result).toEqual({
      address: DELEGATION,
      chainId: UniverseChainId.Mainnet,
      nonce: 5,
      r: '0x11',
      s: '0x22',
      yParity: 1,
    })
  })

  it('should skip eth_getTransactionCount when nonce is provided for JSON-RPC accounts', async () => {
    const request = jest.fn().mockResolvedValueOnce({
      chainId: UniverseChainId.Mainnet,
      address: DELEGATION,
      nonce: 3,
      r: '0xaa',
      s: '0xbb',
      v: 28n,
    })

    await signDelegateAuthorization({
      walletClient: createTestJsonRpcWalletClient(EOA, request),
      chainId: UniverseChainId.Mainnet,
      contractAddress: DELEGATION,
      nonce: 3,
    })

    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith({
      method: 'wallet_signAuthorization',
      params: [
        {
          chainId: UniverseChainId.Mainnet,
          address: DELEGATION,
          contractAddress: DELEGATION,
          nonce: 3,
        },
      ],
    })
  })

  it('should use account.signAuthorization for local accounts', async () => {
    const signed = {
      address: DELEGATION,
      chainId: UniverseChainId.Mainnet,
      nonce: 0,
      r: '0x11' as const,
      s: '0x22' as const,
      yParity: 0,
    }

    const walletClient = createTestLocalWalletClient()
    const account = walletClient.account
    if (!isLocalSignAuthorizationAccount(account)) {
      throw new Error('test double: expected local signAuthorization account')
    }
    const signSpy = jest.spyOn(account, 'signAuthorization').mockResolvedValue(signed)

    const result = await signDelegateAuthorization({
      walletClient,
      chainId: UniverseChainId.Mainnet,
    })

    expect(signSpy).toHaveBeenCalledWith({
      chainId: UniverseChainId.Mainnet,
      address: UNISWAP_DELEGATION_ADDRESS,
      contractAddress: UNISWAP_DELEGATION_ADDRESS,
    })
    expect(result).toEqual(signed)
    signSpy.mockRestore()
  })

  it('should throw when chainId does not support EIP-7702', async () => {
    await expect(
      signDelegateAuthorization({
        walletClient: createTestJsonRpcWalletClient(EOA, jest.fn()),
        chainId: 999999,
      }),
    ).rejects.toThrow('EIP-7702 is not supported')
  })

  it('should throw when JSON-RPC wallet lacks request', async () => {
    await expect(
      signDelegateAuthorization({
        walletClient: createTestJsonRpcWalletClientWithoutRequest(EOA),
        chainId: UniverseChainId.Mainnet,
      }),
    ).rejects.toThrow('wallet_signAuthorization')
  })

  it('should map wallet_signAuthorization RPC not found to a user-facing error', async () => {
    const request = jest.fn().mockImplementation(async ({ method }) => {
      if (method === 'eth_getTransactionCount') {
        return '0x0'
      }
      throw new Error('The method "wallet_signAuthorization" does not exist / is not available.')
    })
    await expect(
      signDelegateAuthorization({
        walletClient: createTestJsonRpcWalletClient(EOA, request),
        chainId: UniverseChainId.Mainnet,
      }),
    ).rejects.toThrow('Your wallet does not support EIP-7702 authorization signing')
  })
})

describe(toViemSignedAuthorization, () => {
  it('should map address to contractAddress for viem eip7702 sendTransaction', () => {
    const normalized = normalizeSignedAuthorization({
      chainId: UniverseChainId.Mainnet,
      address: DELEGATION,
      nonce: 1,
      r: '0x11',
      s: '0x22',
      yParity: 0,
    })

    expect(toViemSignedAuthorization(normalized)).toEqual({
      contractAddress: DELEGATION,
      chainId: UniverseChainId.Mainnet,
      nonce: 1,
      r: '0x11',
      s: '0x22',
      yParity: 0,
    })
  })
})

describe('normalizeSignedAuthorization', () => {
  it('should derive yParity from v when yParity is omitted', () => {
    const normalized = normalizeSignedAuthorization({
      chainId: 1,
      address: DELEGATION,
      nonce: 2,
      r: '0x11',
      s: '0x22',
      v: 27n,
    })
    expect(normalized.yParity).toBe(1)
  })

  it('should accept contractAddress alias for address', () => {
    const normalized = normalizeSignedAuthorization({
      chainId: 1,
      contractAddress: DELEGATION,
      nonce: 0,
      r: '0x11',
      s: '0x22',
      yParity: 0,
    })
    expect(normalized.address).toBe(DELEGATION)
  })
})
