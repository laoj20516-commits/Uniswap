import { UniswapXOrderDetails } from 'state/signatures/types'
import {
  TransactionStatus,
  TransactionType,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

/**
 * Activity type used by the mini-portfolio feed. All activity types support a detail sheet
 * via ActivityDetailModal; currency display uses CurrencyInfo for consistent symbol/name/logo.
 */
export type Activity = {
  hash: string
  chainId: UniverseChainId
  outputChainId?: UniverseChainId
  status: TransactionStatus
  offchainOrderDetails?: UniswapXOrderDetails
  statusMessage?: string
  timestamp: number
  title: string
  descriptor?: string | JSX.Element
  logos?: Array<string | undefined>
  /** Token/currency display info (symbol, name, logo); used by list and detail sheet. */
  currencyInfos?: Array<CurrencyInfo | undefined>
  otherAccount?: string
  from: string
  nonce?: number | null
  prefixIconSrc?: string
  suffixIconSrc?: string
  cancelled?: boolean
  isSpam?: boolean
  type?: TransactionType
}

export type ActivityMap = { [id: string]: Activity | undefined }
