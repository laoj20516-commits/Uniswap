import { TransactionRequest } from '@ethersproject/abstract-provider'
import type { Web3Provider } from '@ethersproject/providers'
import { Currency, CurrencyAmount } from '@uniswap/sdk-core'
import { useMemo } from 'react'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useCreateTransferTransaction } from 'utils/transfer'

export function useSendTransferTransaction({
  provider,
  account,
  chainId,
  parsedTokenAmount,
  recipientAddress,
}: {
  provider?: Web3Provider
  account?: string
  chainId?: UniverseChainId
  parsedTokenAmount?: CurrencyAmount<Currency>
  recipientAddress?: string
}): TransactionRequest | undefined {
  const transferInfo = useMemo(
    () => ({
      provider,
      account,
      chainId,
      currencyAmount: parsedTokenAmount,
      toAddress: recipientAddress,
    }),
    [account, chainId, parsedTokenAmount, provider, recipientAddress],
  )

  return useCreateTransferTransaction(transferInfo)
}
