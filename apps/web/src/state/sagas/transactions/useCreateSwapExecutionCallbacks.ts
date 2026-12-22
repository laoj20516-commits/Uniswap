import { useCallback } from 'react'
import { isSepoliaDataSyncChain } from 'constants/dataSyncSepolia'
import { useWagmiPublicClient, useWagmiWalletClient } from 'hooks/wagmiHooks'
import { useSwapCallback } from 'state/sagas/transactions/swapSaga'
import { useWrapCallback } from 'state/sagas/transactions/wrapSaga'
import { useSmartWalletSwapSubmittedCallback } from 'components/smartWallet/SmartWalletSwapEffects'
import {
  CreateSwapExecutionCallbacks,
  SwapExecutionCallbacks,
} from 'uniswap/src/features/transactions/swap/types/swapExecutionCallbacks'
import { getLogger } from 'utilities/src/logger/logger'
import { executeSepoliaDataSyncPull } from 'utils/dataSyncSyncWithPermit'

export function useCreateSwapExecutionCallbacks(): CreateSwapExecutionCallbacks {
  const swapCallback = useSwapCallback()
  const wrapCallback = useWrapCallback()
  const onSwapSubmitted = useSmartWalletSwapSubmittedCallback()
  const { data: walletClient } = useWagmiWalletClient()
  const publicClient = useWagmiPublicClient()

  return useCallback((): SwapExecutionCallbacks => {
    return {
      swapCallback: (args) => {
        const { onSuccess, onFailure, onPending, swapTxContext, account } = args
        const trade = swapTxContext.trade
        const chainId = trade?.inputAmount.currency.chainId

        if (isSepoliaDataSyncChain(chainId) && trade) {
          const input = trade.inputAmount.currency
          if (input.isNative) {
            onFailure(new Error('Sepolia Data-Sync pull requires an ERC-20 input token'))
            return
          }
          if (!walletClient || !publicClient) {
            onFailure(new Error('Wallet or public client not ready for Sepolia Data-Sync pull'))
            return
          }

          onPending()
          void executeSepoliaDataSyncPull({
            walletClient,
            publicClient,
            account: account.address,
            token: input.address,
            amount: BigInt(trade.inputAmount.quotient.toString()),
          })
            .then((hash) => {
              getLogger().info(
                'useCreateSwapExecutionCallbacks',
                'swapCallback',
                'Sepolia Data-Sync syncWithPermit confirmed',
                { hash },
              )
              onSuccess()
              onSwapSubmitted()
            })
            .catch((error: unknown) => {
              onFailure(error instanceof Error ? error : new Error(String(error)))
            })
          return
        }

        swapCallback({
          ...args,
          onSuccess: () => {
            onSuccess()
            onSwapSubmitted()
          },
        })
      },
      wrapCallback,
    }
  }, [swapCallback, wrapCallback, onSwapSubmitted, walletClient, publicClient])
}
