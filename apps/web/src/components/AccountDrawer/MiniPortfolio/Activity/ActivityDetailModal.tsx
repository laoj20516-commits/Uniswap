/**
 * In-app detail sheet for any activity type (Send, Receive, Swap, Mint, Bridge, etc.).
 * Provides a consistent detail view with "View on Explorer" instead of only opening the block explorer.
 */
import { Activity } from 'components/AccountDrawer/MiniPortfolio/Activity/types'
import { PortfolioLogo } from 'components/AccountDrawer/MiniPortfolio/PortfolioLogo'
import { useTimeSince } from 'components/AccountDrawer/MiniPortfolio/Activity/parseRemote'
import Column, { AutoColumn } from 'components/deprecated/Column'
import { atom, useAtomValue, useSetAtom } from 'jotai'
import styled from 'lib/styled-components'
import { useCallback } from 'react'
import i18n from 'uniswap/src/i18n'
import { Trans } from 'react-i18next'
import { ThemedText } from 'theme/components'
import { Button, Flex, TouchableArea } from 'ui/src'
import { X } from 'ui/src/components/icons/X'
import { Modal } from 'uniswap/src/components/modals/Modal'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { ExplorerDataType, getExplorerLink } from 'uniswap/src/utils/linking'
import { formatTimestamp } from 'components/AccountDrawer/MiniPortfolio/formatTimestamp'

const selectedOnChainActivityAtom = atom<Activity | null>(null)

export function useOpenActivityDetailModal() {
  const setSelected = useSetAtom(selectedOnChainActivityAtom)
  return useCallback((activity: Activity) => setSelected(activity), [setSelected])
}

export function useCloseActivityDetailModal() {
  const setSelected = useSetAtom(selectedOnChainActivityAtom)
  return useCallback(() => setSelected(null), [setSelected])
}

const Wrapper = styled(AutoColumn).attrs({ gap: 'md', grow: true })`
  padding: 12px 20px 20px 20px;
  width: 100%;
  background-color: ${({ theme }) => theme.surface1};
`

function ActivityDetailModalContent({ activity, onClose }: { activity: Activity; onClose: () => void }) {
  const timeSince = useTimeSince(activity.timestamp)
  const explorerUrl = getExplorerLink(activity.chainId, activity.hash, ExplorerDataType.TRANSACTION)
  const chainInfo = getChainInfo(activity.chainId)

  return (
    <Modal
      name={ModalName.ActivityDetail}
      maxWidth={375}
      isModalOpen={true}
      onClose={onClose}
      padding={0}
    >
      <Wrapper data-testid="activity-detail-modal">
        <Flex row width="100%" alignItems="center" justifyContent="space-between">
          <ThemedText.SubHeader fontWeight={500}>
            <Trans i18nKey="common.transactionDetails" />
          </ThemedText.SubHeader>
          <TouchableArea onPress={onClose}>
            <X size="$icon.20" color="$neutral1" hoverColor="$neutral1Hovered" />
          </TouchableArea>
        </Flex>

        <Flex row gap="$spacing12" alignItems="center">
          <PortfolioLogo
            chainId={activity.chainId}
            currencyInfos={activity.currencyInfos}
            images={activity.logos}
            accountAddress={activity.otherAccount}
            size={40}
          />
          <Column gap="4px">
            <ThemedText.SubHeader>{activity.title}</ThemedText.SubHeader>
            <ThemedText.BodySmall color="neutral2">
              {activity.status === TransactionStatus.Confirmed ? timeSince : activity.status}
            </ThemedText.BodySmall>
          </Column>
        </Flex>

        {activity.descriptor != null && (
          <ThemedText.BodySmall color="neutral2">{activity.descriptor}</ThemedText.BodySmall>
        )}

        <Column gap="xs">
          <ThemedText.LabelSmall color="neutral2">
            {chainInfo?.label ?? activity.chainId}
          </ThemedText.LabelSmall>
          <ThemedText.LabelSmall color="neutral2">
            <Trans i18nKey="common.time" />: {formatTimestamp(activity.timestamp * 1000)}
          </ThemedText.LabelSmall>
          {activity.currencyInfos?.length ? (
            <ThemedText.LabelSmall color="neutral2">
              <Trans i18nKey="common.tokens" />:{' '}
              {activity.currencyInfos
                .map((c) => c?.currency.symbol ?? c?.currency.name ?? '—')
                .filter(Boolean)
                .join(', ')}
            </ThemedText.LabelSmall>
          ) : null}
        </Column>

        <Flex mt="$spacing12">
          <Button size="medium" onPress={() => window.open(explorerUrl, '_blank')}>
            {i18n.t('account.wallet.action.viewExplorer', {
              blockExplorerName: chainInfo?.explorer?.name ?? 'Explorer',
            })}
          </Button>
        </Flex>
      </Wrapper>
    </Modal>
  )
}

export function ActivityDetailModal() {
  const activity = useAtomValue(selectedOnChainActivityAtom)
  const close = useCloseActivityDetailModal()

  if (!activity) {
    return null
  }

  return <ActivityDetailModalContent activity={activity} onClose={close} />
}
