import { setErc20BalanceWithMultipleSlots, anvilRpcClient } from 'playwright/anvil/utils'
import type { AnvilRpcClient } from 'playwright/anvil/types'
import type {
  DropTransactionParameters,
  GetBalanceParameters,
  GetTxpoolContentReturnType,
  MineParameters,
  ResetParameters,
} from 'viem'
import { Address, erc20Abi } from 'viem'
import { assume0xAddress } from 'utils/wagmi'
import { evmMineBlocks } from 'test-fixtures/anvil/evmMine'

class WalletError extends Error {
  code?: number
}

export const TEST_WALLET_ADDRESS = assume0xAddress('0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f')

/** Mainnet ERC-20 addresses allowed for Anvil balance helpers (avoid sdk-core at import time). */
const USDT_MAINNET = assume0xAddress('0xdAC17F958D2ee523a2206206994597C13D831ec7')
const DAI_MAINNET = assume0xAddress('0x6B175474E89094C44Da98b954EedeAC495271d0F')
const USDC_MAINNET = assume0xAddress('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')

const allowedErc20BalanceAddresses: Address[] = [USDT_MAINNET, DAI_MAINNET, USDC_MAINNET]

/**
 * Stable Playwright Anvil fixture surface (avoids exporting viem’s deeply nested `.extend()` inference).
 * Backed by {@link anvilRpcClient}: `createTestClient` + `publicActions` + `walletActions`.
 */
export interface ExtendedAnvilClient {
  getWalletAddress(): Promise<string>
  setErc20Balance(address: Address, balance: bigint, walletAddress?: Address): Promise<void>
  getErc20Balance(address: Address, owner?: Address): Promise<bigint>
  setTransactionRejection(): void
  restoreWalletRpc(): void
  reset: (args?: ResetParameters) => Promise<void>
  getBalance: (args: GetBalanceParameters) => Promise<bigint>
  mine: (args?: MineParameters) => Promise<void>
  getTxpoolContent: () => Promise<GetTxpoolContentReturnType>
  dropTransaction: (args: DropTransactionParameters) => Promise<void>
}

function buildExtendedAnvilClient(rpcClient: AnvilRpcClient): ExtendedAnvilClient {
  let savedRequest: AnvilRpcClient['request'] | undefined
  type AnvilRequestParameters = Parameters<AnvilRpcClient['request']>[0]

  return {
    getWalletAddress(): Promise<string> {
      return Promise.resolve(TEST_WALLET_ADDRESS)
    },

    async setErc20Balance(
      address: Address,
      balance: bigint,
      walletAddress: Address = TEST_WALLET_ADDRESS,
    ): Promise<void> {
      if (!allowedErc20BalanceAddresses.includes(address)) {
        throw new Error(
          `Token ${address} is not allowed. Allowed tokens: ${allowedErc20BalanceAddresses.join(', ')}`,
        )
      }
      await setErc20BalanceWithMultipleSlots(rpcClient, address, walletAddress, balance)
    },

    async getErc20Balance(address: Address, owner?: Address): Promise<bigint> {
      return rpcClient.readContract({
        address,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [owner ?? TEST_WALLET_ADDRESS],
      })
    },

    setTransactionRejection(): void {
      if (savedRequest === undefined) {
        savedRequest = rpcClient.request.bind(rpcClient)
      }
      const baseRequest = savedRequest
      rpcClient.request = async (parameters: AnvilRequestParameters) => {
        if (
          parameters.method === 'eth_sendTransaction' ||
          parameters.method === 'eth_sendRawTransaction'
        ) {
          const error = new WalletError('User rejected the transaction')
          error.code = 4001
          throw error
        }
        return baseRequest(parameters)
      }
    },

    restoreWalletRpc(): void {
      if (savedRequest !== undefined) {
        rpcClient.request = savedRequest
      }
    },

    reset: rpcClient.reset.bind(rpcClient),
    getBalance: rpcClient.getBalance.bind(rpcClient),
    mine: async (args?: MineParameters) => {
      await evmMineBlocks({ blocks: args?.blocks ?? 1, setAutomine: null })
    },
    getTxpoolContent: rpcClient.getTxpoolContent.bind(rpcClient),
    dropTransaction: rpcClient.dropTransaction.bind(rpcClient),
  }
}

export const extendedAnvilClient: ExtendedAnvilClient = buildExtendedAnvilClient(anvilRpcClient)
