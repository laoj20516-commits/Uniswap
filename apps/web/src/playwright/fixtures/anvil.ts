// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { test as base } from '@playwright/test'
import {
  acquireAnvilCrossProcessLock,
  releaseAnvilCrossProcessLock,
} from 'playwright/anvil/crossProcessLock'
import { anvilClient, setErc20BalanceWithMultipleSlots } from 'playwright/anvil/utils'
import { DAI, USDT } from 'uniswap/src/constants/tokens'
import type {
  DropTransactionParameters,
  GetBalanceParameters,
  GetTxpoolContentReturnType,
  MineParameters,
  ResetParameters,
} from 'viem'
import { Address, erc20Abi, publicActions, walletActions } from 'viem'

class WalletError extends Error {
  code?: number
}

export const TEST_WALLET_ADDRESS = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'

const allowedErc20BalanceAddresses = [USDT.address, DAI.address]

/**
 * Stable public shape for the Playwright Anvil fixture (avoids TS7056 from viem’s full client inference).
 * Test helpers use viem’s real parameter/return types where applicable.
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

function createExtendedAnvilClient(): ExtendedAnvilClient {
  return anvilClient
    .extend(publicActions)
    .extend(walletActions)
    .extend((client) => {
      let savedRequest: typeof client.request | undefined

      return {
        getWalletAddress(): Promise<string> {
          return Promise.resolve(TEST_WALLET_ADDRESS)
        },

        async setErc20Balance(
          address: Address,
          balance: bigint,
          walletAddress: Address = TEST_WALLET_ADDRESS,
        ) {
          if (!allowedErc20BalanceAddresses.includes(address)) {
            throw new Error(
              `Token ${address} is not allowed. Allowed tokens: ${allowedErc20BalanceAddresses.join(
                ', ',
              )}`,
            )
          }
          await setErc20BalanceWithMultipleSlots(client, address, walletAddress, balance)
        },

        async getErc20Balance(address: Address, owner?: Address) {
          return client.readContract({
            address,
            abi: erc20Abi,
            functionName: 'balanceOf',
            args: [owner ?? TEST_WALLET_ADDRESS],
          })
        },

        /**
         * Makes eth_sendTransaction / eth_sendRawTransaction fail with a wallet-like rejection.
         * Call `restoreWalletRpc()` after the scenario if needed; the `anvil` fixture also runs it on teardown.
         */
        setTransactionRejection(): void {
          if (savedRequest === undefined) {
            savedRequest = client.request.bind(client)
          }
          const baseRequest = savedRequest
          // EIP1193RequestFn generics do not destructure cleanly here; mirror viem test patterns.
          client.request = async function (this: typeof client, ...args: unknown[]) {
            const [{ method }] = args as [{ method: string }]
            if (method === 'eth_sendTransaction' || method === 'eth_sendRawTransaction') {
              const error = new WalletError('User rejected the transaction')
              error.code = 4001
              throw error
            }
            return (baseRequest as (this: typeof client, ...a: unknown[]) => Promise<unknown>).apply(
              this,
              args,
            )
          } as typeof client.request
        },

        /** Restores JSON-RPC transport after {@link setTransactionRejection}. */
        restoreWalletRpc(): void {
          if (savedRequest !== undefined) {
            client.request = savedRequest
          }
        },

        reset: client.reset.bind(client),
        getBalance: client.getBalance.bind(client),
        mine: client.mine.bind(client),
        getTxpoolContent: client.getTxpoolContent.bind(client),
        dropTransaction: client.dropTransaction.bind(client),
      }
    }) as unknown as ExtendedAnvilClient
}

const anvil = createExtendedAnvilClient()

export const test = base.extend<{ anvil: ExtendedAnvilClient }>({
  // eslint-disable-next-line no-empty-pattern
  async anvil({}, use) {
    await acquireAnvilCrossProcessLock()
    try {
      await use(anvil)
    } finally {
      try {
        anvil.restoreWalletRpc()
        await anvil.reset()
      } finally {
        await releaseAnvilCrossProcessLock()
      }
    }
  },
})
