/**
 * Hook to query transactionNotification (e.g. for bridge-related tx when isBridging: true).
 * Used by web and desktop (Electron) to poll notification status.
 */

import type { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  useTransactionNotificationQuery,
  type TransactionNotificationQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

export interface UseTransactionNotificationArgs {
  chain: Chain
  address: string
  transactionHash: string
  isBridging?: boolean
  skip?: boolean
}

export type TransactionNotificationData = NonNullable<
  NonNullable<TransactionNotificationQuery['transactionNotification']>
>

export function useTransactionNotification({
  chain,
  address,
  transactionHash,
  isBridging,
  skip = false,
}: UseTransactionNotificationArgs): ReturnType<typeof useTransactionNotificationQuery> & {
  notification: TransactionNotificationData | undefined
} {
  const query = useTransactionNotificationQuery({
    variables: {
      chain,
      address,
      transactionHash,
      isBridging: isBridging ?? undefined,
    },
    skip: skip || !transactionHash || !address,
  })

  return {
    ...query,
    notification: query.data?.transactionNotification ?? undefined,
  }
}
