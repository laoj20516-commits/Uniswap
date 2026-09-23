import type { LocalSignAuthorizationAccount } from 'uniswap/src/features/smartWallet/eip7702/authorization'
import { createWalletClient, custom, type Address, type WalletClient } from 'viem'
import { privateKeyToAccount, toAccount } from 'viem/accounts'
import { mainnet } from 'viem/chains'

export type JsonRpcRequestFn = (args: { method: string; params?: unknown[] }) => Promise<unknown>

/** Default EOA for JSON-RPC wallet client test doubles (Anvil account #8). */
export const TEST_JSON_RPC_EOA = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f' as Address

/** JSON-RPC wallet client stub (extension / injected) with a controllable `request` bridge. */
export function createTestJsonRpcWalletClient(
  address: Address,
  request: JsonRpcRequestFn,
): WalletClient {
  return createWalletClient({
    account: { address, type: 'json-rpc' },
    chain: mainnet,
    transport: custom({
      request({ method, params }) {
        return request({ method, params })
      },
    }),
  })
}

/** Injected wallet whose provider does not implement `wallet_signAuthorization`. */
export function createTestJsonRpcWalletClientWithoutSignAuthorization(
  address: Address = TEST_JSON_RPC_EOA,
): WalletClient {
  return createTestJsonRpcWalletClient(address, async ({ method }) => {
    if (method === 'wallet_signAuthorization') {
      throw new Error('The method "wallet_signAuthorization" does not exist / is not available.')
    }
    return '0x0'
  })
}

/** Injected wallet that exposes `wallet_signAuthorization` but rejects probe params (method exists). */
export function createTestJsonRpcWalletClientWithSignAuthorizationRpc(
  address: Address = TEST_JSON_RPC_EOA,
): WalletClient {
  return createTestJsonRpcWalletClient(address, async ({ method }) => {
    if (method === 'wallet_signAuthorization') {
      const error = new Error('Invalid params') as Error & { code: number }
      error.code = -32602
      throw error
    }
    return '0x0'
  })
}

/** Minimal JSON-RPC client used when resolver/probe only needs a real `walletClient.request`. */
export function createTestJsonRpcWalletClientWithNoopRequest(
  address: Address = TEST_JSON_RPC_EOA,
): WalletClient {
  return createTestJsonRpcWalletClient(address, async () => '0x0')
}

/**
 * Local signer double with `account.signAuthorization` (Anvil #0).
 * viem `privateKeyToAccount` does not expose it; wallet uses Keyring `toAccount` in production.
 */
export function createTestLocalWalletClient(): WalletClient {
  const baseAccount = privateKeyToAccount(
    '0xac0974bec39a17e36ba4a66b2aea08e193edbc0994b8eb40dcee4c6160b93956',
  )
  const account: LocalSignAuthorizationAccount = {
    ...baseAccount,
    async signAuthorization() {
      throw new Error('signAuthorization must be mocked in tests')
    },
  }
  return createWalletClient({
    account,
    chain: mainnet,
    transport: custom({
      request() {
        return Promise.reject(new Error('Unexpected JSON-RPC in local wallet client test double'))
      },
    }),
  })
}

/**
 * Wallet client whose account exposes `experimental_signAuthorization` (viem `CustomSource`).
 * Matches `walletClientSupportsSignAuthorization` production probe (`in account` on web).
 */
export function createTestJsonRpcWalletClientWithExperimentalSignAuthorization(
  address: Address = TEST_JSON_RPC_EOA,
): WalletClient {
  const rejectRpc = (): Promise<never> =>
    Promise.reject(new Error('Unexpected JSON-RPC in experimental_signAuthorization test double'))

  const account = toAccount({
    address,
    async experimental_signAuthorization(parameters) {
      return {
        contractAddress: parameters.contractAddress,
        chainId: parameters.chainId,
        nonce: parameters.nonce,
        r: '0x11',
        s: '0x22',
        yParity: 0,
      }
    },
    signMessage: rejectRpc,
    signTransaction: rejectRpc,
    signTypedData: rejectRpc,
  })

  return createWalletClient({
    account,
    chain: mainnet,
    transport: custom({
      request: rejectRpc,
    }),
  })
}

/** Simulates injected wallets that expose an account but not `wallet_signAuthorization` on the client. */
export function createTestJsonRpcWalletClientWithoutRequest(address: Address): WalletClient {
  const client = createTestJsonRpcWalletClient(address, async () => '0x')
  const handler: ProxyHandler<WalletClient> = {
    get(target, prop, receiver): unknown {
      if (prop === 'request') {
        return undefined
      }
      const value: unknown = Reflect.get(target, prop, receiver)
      return value
    },
  }
  return new Proxy(client, handler)
}
