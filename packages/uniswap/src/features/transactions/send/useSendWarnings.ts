import { TFunction } from 'i18next'
import isEqual from 'lodash/isEqual'
import { Warning } from 'uniswap/src/components/modals/WarningModal/types'
import { getSendWarnings } from 'uniswap/src/features/transactions/send/getSendWarnings'
import { DerivedSendInfo } from 'uniswap/src/features/transactions/send/types'
import { useIsOffline } from 'utilities/src/connection/useIsOffline'
import { useMemoCompare } from 'utilities/src/react/hooks'

export { getSendWarnings } from 'uniswap/src/features/transactions/send/getSendWarnings'

export function useSendWarnings(t: TFunction, derivedSendInfo: DerivedSendInfo): Warning[] {
  const offline = useIsOffline()

  return useMemoCompare(() => getSendWarnings(t, derivedSendInfo, offline), isEqual)
}
