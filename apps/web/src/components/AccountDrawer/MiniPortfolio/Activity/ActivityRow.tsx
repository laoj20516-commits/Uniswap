import { InterfaceElementName } from 'uniswap/src/features/telemetry/events'
import { useOpenActivityDetailModal } from 'components/AccountDrawer/MiniPortfolio/Activity/ActivityDetailModal'
import { useOpenOffchainActivityModal } from 'components/AccountDrawer/MiniPortfolio/Activity/OffchainActivityModal'
import { useTimeSince } from 'components/AccountDrawer/MiniPortfolio/Activity/parseRemote'
import { Activity } from 'components/AccountDrawer/MiniPortfolio/Activity/types'
import { PortfolioLogo } from 'components/AccountDrawer/MiniPortfolio/PortfolioLogo'
import PortfolioRow from 'components/AccountDrawer/MiniPortfolio/PortfolioRow'
import AlertTriangleFilled from 'components/Icons/AlertTriangleFilled'
import { LoaderV2 } from 'components/Icons/LoadingSpinner'
import React, { useCallback, useMemo } from 'react'
import { SignatureType } from 'state/signatures/types'
import { Flex, Text } from 'ui/src'
import { BridgeIcon } from 'uniswap/src/components/CurrencyLogo/SplitLogo'
import {
  TransactionStatus,
  TransactionType,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useENSName } from 'uniswap/src/features/ens/api'
import Trace from 'uniswap/src/features/telemetry/Trace'
import { ExplorerDataType, getExplorerLink } from 'uniswap/src/utils/linking'
import { isHash } from 'viem'

/** Icon override per activity type (e.g. Bridge); avoids one-off branches in the row. */
const ACTIVITY_TYPE_ICON: Partial<Record<TransactionType, React.ReactNode>> = {
  [TransactionType.Bridging]: BridgeIcon,
}

function StatusIndicator({
  activity: { status, timestamp, offchainOrderDetails },
}: {
  activity: Activity
}) {
  const timeSince = useTimeSince(timestamp)

  switch (status) {
    case TransactionStatus.Pending:
      if (offchainOrderDetails?.type === SignatureType.SIGN_LIMIT) {
        return null
      }
      return <LoaderV2 />
    case TransactionStatus.Confirmed:
      return (
        <Text color="$neutral2" fontSize={14} lineHeight={24} fontFamily="$body" fontWeight={500}>
          {timeSince}
        </Text>
      )
    case TransactionStatus.Failed:
      return <AlertTriangleFilled />
  }
}

/** WEB-4550: Replace address in descriptor with ENS name when available. */
function useDescriptorWithENS(descriptor: string | JSX.Element | undefined, otherAccount: string | undefined): string | JSX.Element | undefined {
  const { data: ensName } = useENSName((otherAccount ?? undefined) as `0x${string}` | undefined)

  return useMemo(() => {
    if (descriptor == null || typeof descriptor !== 'string' || !otherAccount || !ensName) {
      return descriptor
    }
    const escaped = otherAccount.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // escaped is from activity.otherAccount (user-controlled), used only for replace; safe for RegExp
    const replacer = new RegExp(escaped, 'gi') // eslint-disable-line security/detect-non-literal-regexp
    return descriptor.replace(replacer, ensName)
  }, [descriptor, otherAccount, ensName])
}

export function ActivityRow({ activity }: { activity: Activity }) {
  const {
    chainId,
    title,
    descriptor,
    otherAccount,
    currencyInfos,
    hash,
    prefixIconSrc,
    suffixIconSrc,
    offchainOrderDetails,
    logos,
    type,
  } = activity

  const descriptorDisplay = useDescriptorWithENS(descriptor, otherAccount)
  const customIcon = type != null ? ACTIVITY_TYPE_ICON[type] : undefined

  const openOffchainActivityModal = useOpenOffchainActivityModal()
  const openActivityDetailModal = useOpenActivityDetailModal()

  const explorerUrl = getExplorerLink(chainId, hash, ExplorerDataType.TRANSACTION)

  const onClick = useCallback(() => {
    if (offchainOrderDetails) {
      openOffchainActivityModal(offchainOrderDetails, {
        inputLogo: activity?.logos?.[0],
        outputLogo: activity?.logos?.[1],
      })
      return
    }
    if (activity.status === TransactionStatus.Pending && !isHash(hash)) {
      return
    }
    openActivityDetailModal(activity)
  }, [
    activity,
    hash,
    offchainOrderDetails,
    openOffchainActivityModal,
    openActivityDetailModal,
  ])

  return (
    <Trace
      logPress
      element={InterfaceElementName.MINI_PORTFOLIO_ACTIVITY_ROW}
      properties={{ hash, chain_id: chainId, explorer_url: explorerUrl }}
    >
      <PortfolioRow
        left={
          <Flex>
            <PortfolioLogo
              chainId={chainId}
              currencyInfos={currencyInfos}
              images={logos}
              accountAddress={otherAccount}
              customIcon={customIcon}
            />
          </Flex>
        }
        title={
          <Flex row alignItems="center" justifyContent="space-between" flex={1} gap="$gap4">
            <Flex row gap="$gap4" alignItems="center" flexShrink={1} minWidth={0}>
              {prefixIconSrc && <img height={14} width={14} src={prefixIconSrc} alt="" />}
              <Text variant="subheading2" numberOfLines={1} ellipsizeMode="tail">
                {title}
              </Text>
              {suffixIconSrc && <img height={14} width={14} src={suffixIconSrc} alt="" />}
            </Flex>
            <StatusIndicator activity={activity} />
          </Flex>
        }
        descriptor={
          <Text
            color="$neutral2"
            variant="body3"
            numberOfLines={1}
            ellipsizeMode="tail"
            maxWidth="100%"
          >
            {descriptorDisplay}
          </Text>
        }
        onClick={onClick}
      />
    </Trace>
  )
}
