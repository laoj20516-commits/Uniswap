import { JsonRpcProvider } from '@ethersproject/providers'
import {
  Parser,
  ProxyAbiFetcher,
  SourcifyAbiFetcher,
  Transaction,
  TransactionDescription,
} from 'no-yolo-signatures'
import { useEffect, useMemo, useState } from 'react'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { RPCType, UniverseChainId } from 'uniswap/src/features/chains/types'
import { EthTransaction } from 'uniswap/src/types/walletConnect'
import { getLogger } from 'utilities/src/logger/logger'
import { EtherscanV2AbiFetcher } from 'wallet/src/utils/etherscanV2AbiFetcher'

/**
 * WalletConnect calldata decode.
 *
 * Upstream `UniverseChainInfo.explorer` is `{ name, url }` only (no `apiURL`).
 * `no-yolo-signatures` `ExplorerAbiFetcher` still hits deprecated Etherscan V1 `/api`.
 * Use Sourcify (chainId) + Etherscan API V2 (`chainid` query) instead of chainInfo apiURL.
 */
function getEtherscanApiKey(): string | undefined {
  const key = process.env.REACT_APP_ETHERSCAN_API_KEY
  return key && key.trim() !== '' ? key.trim() : undefined
}

export function useNoYoloParser(
  transaction: EthTransaction,
  chainId?: UniverseChainId,
): { parsedTransactionData: TransactionDescription | undefined; isLoading: boolean } {
  const [isLoading, setIsLoading] = useState(true)
  const [parsedTransactionData, setParsedTransactionData] = useState<
    TransactionDescription | undefined
  >(undefined)
  const { from, to, value, data } = transaction

  const parser = useMemo(() => {
    if (!chainId) {
      return new Parser({ abiFetchers: [] })
    }

    const rpcUrls = getChainInfo(chainId).rpcUrls
    const sourcifyAbiFetcher = new SourcifyAbiFetcher(chainId)
    const etherscanV2AbiFetcher = new EtherscanV2AbiFetcher(chainId, getEtherscanApiKey())
    const abiFetchers = [sourcifyAbiFetcher, etherscanV2AbiFetcher]

    const rpcUrl =
      rpcUrls?.default?.http[0] ||
      rpcUrls?.[RPCType.Public]?.http[0] ||
      rpcUrls?.[RPCType.PublicAlt]?.http[0]
    const provider = new JsonRpcProvider(rpcUrl)

    const proxyAbiFetcher = new ProxyAbiFetcher(provider, abiFetchers)

    return new Parser({ abiFetchers: [proxyAbiFetcher, ...abiFetchers] })
  }, [chainId])

  useEffect(() => {
    const parseResult = async (): Promise<TransactionDescription | undefined> => {
      // no-yolo-parser library expects these fields to be defined
      if (!from || !to || !data) {
        return undefined
      }
      return parser.parseAsResult(transaction as Transaction).then((result) => {
        if (!result.transactionDescription.ok) {
          throw result.transactionDescription.error
        }

        return result.transactionDescription.result
      })
    }

    parseResult()
      .then(setParsedTransactionData)
      .catch((error) => {
        setParsedTransactionData(undefined)
        getLogger().warn('RequestMessage', 'DecodedDataDetails', 'Could not parse data', error)
      })
      .finally(() => {
        setIsLoading(false)
      })
  }, [data, from, parser, to, transaction, value])

  return { parsedTransactionData, isLoading }
}
