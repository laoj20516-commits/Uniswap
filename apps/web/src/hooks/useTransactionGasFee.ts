import type { TransactionRequest } from '@ethersproject/abstract-provider'
import { useMemo } from 'react'
import { useTransactionGasFee as useSharedTransactionGasFee } from 'uniswap/src/features/gas/hooks'
import type {
  TransactionEip1559FeeParams,
  TransactionLegacyFeeParams,
} from 'uniswap/src/features/gas/types'

/**
 * Legacy web speed enum — Send / Cancel still pass it for call-site stability.
 * Production Gas Service uses the active gas strategy via {@link useSharedTransactionGasFee}
 * (not normal/fast/urgent tiers on the wire).
 */
export enum GasSpeed {
  Normal = 'normal',
  Fast = 'fast',
  Urgent = 'urgent',
}

/** Web Send / Cancel surface (subset of shared {@link import('uniswap/src/features/gas/types').GasFeeResult}). */
export interface GasFeeResult {
  value?: string
  isLoading: boolean
  params?: TransactionLegacyFeeParams | TransactionEip1559FeeParams
}

/**
 * Gas Service closed loop (production): `uniswapUrls.apiBaseUrl` + `/v1/gas-fee`
 * via shared `useTransactionGasFee` / `UniswapApiClient`.
 *
 * Do not concatenate `REACT_APP_UNISWAP_BASE_API_URL` (GraphQL mount `/v1/graphql`) —
 * that yields `POST /v1/graphql/v1/gas-fee` → 400 Missing query (diary 20260820-223651).
 */
export function useTransactionGasFee(
  tx?: TransactionRequest,
  _speed: GasSpeed = GasSpeed.Urgent,
  skip: boolean = !tx,
): GasFeeResult {
  // Production GasFeeRequestSchema requires chainId — skip incomplete txs (Cancel/Send).
  const skipFetch = skip || tx == null || tx.chainId == null
  const shared = useSharedTransactionGasFee(tx, skipFetch)

  return useMemo(
    () => ({
      value: shared.value,
      isLoading: shared.isLoading,
      params: shared.params,
    }),
    [shared.value, shared.isLoading, shared.params],
  )
}
