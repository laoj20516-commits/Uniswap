import { BottomSheetSectionList } from '@gorhom/bottom-sheet'
import { memo, useCallback, useMemo } from 'react'
import { ListRenderItemInfo, Platform, SectionList, SectionListData } from 'react-native'
import { Flex, Text, TouchableArea, isWeb } from 'ui/src'
import { spacing } from 'ui/src/theme'
import { AccountType } from 'uniswap/src/features/accounts/types'
import { SearchableRecipient } from 'uniswap/src/features/address/types'
import { ENS_SUFFIX } from 'uniswap/src/features/ens/constants'
import { SearchResultType, extractDomain } from 'uniswap/src/features/search/SearchResult'
import { WalletEventName } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { UNITAG_SUFFIX } from 'uniswap/src/features/unitags/constants'
import { useAppInsets } from 'uniswap/src/hooks/useAppInsets'
import { AddressDisplay } from 'wallet/src/components/accounts/AddressDisplay'

interface RecipientListProps {
  renderedInModal?: boolean
  sections: SectionListData<SearchableRecipient>[]
  onPress: (recipient: string) => void
}

/**
 * Web：虚拟列表 + 退场动画易闪屏/错位（EXT-526），仅进场 fadeIn。
 * Native：完整 fadeInOut。removeClippedSubviews 在 iOS/Android 开启；Web 关闭（与 Platform.OS !== 'web' 等价）。
 */
const listFlexEnterExitProps = isWeb
  ? { animateEnter: 'fadeIn' as const }
  : { animateEnterExit: 'fadeInOut' as const }

export function RecipientList({
  onPress,
  sections,
  renderedInModal = false,
}: RecipientListProps): JSX.Element {
  const insets = useAppInsets()

  const sectionsWithStableKeys = useMemo(
    () =>
      sections.map((section, index) => ({
        ...section,
        key:
          section.key ??
          (typeof section.title === 'string' && section.title.length > 0
            ? `recipient-section-${section.title}`
            : `recipient-section-${index}`),
      })),
    [sections],
  )

  const onRecipientPress = useCallback(
    (recipient: SearchableRecipient) => {
      onPress(recipient.address)
    },
    [onPress],
  )

  const renderItem = function ({ item }: ListRenderItemInfo<SearchableRecipient>): JSX.Element {
    return (
      <Flex animation="fast" py="$spacing12" {...listFlexEnterExitProps}>
        <RecipientRow recipient={item} onPress={onRecipientPress} />
      </Flex>
    )
  }

  const List = renderedInModal ? BottomSheetSectionList : SectionList

  return (
    <>
      <List
        contentContainerStyle={{
          paddingBottom: insets.bottom + spacing.spacing12,
        }}
        keyExtractor={key}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="always"
        removeClippedSubviews={Platform.OS === 'android' || Platform.OS === 'ios'}
        renderItem={renderItem}
        renderSectionHeader={SectionHeader}
        sections={sectionsWithStableKeys}
        showsVerticalScrollIndicator={false}
      />
    </>
  )
}

function SectionHeader(info: {
  section: SectionListData<SearchableRecipient>
}): JSX.Element | null {
  return info.section.title ? (
    <Flex animation="fast" backgroundColor="$surface1" py="$spacing8" {...listFlexEnterExitProps}>
      <Text color="$neutral2" variant="subheading2">
        {info.section.title}
      </Text>
    </Flex>
  ) : null
}

function key(recipient: SearchableRecipient): string {
  return `recipient-${recipient.address.trim().toLowerCase()}`
}

interface RecipientProps {
  recipient: SearchableRecipient
  onPress: (recipient: SearchableRecipient) => void
}

export const RecipientRow = memo(function RecipientRow({
  recipient,
  onPress,
}: RecipientProps): JSX.Element {
  const domain = recipient.name
    ? extractDomain(
        recipient.name,
        recipient.isUnitag ? SearchResultType.Unitag : SearchResultType.ENSAddress,
      )
    : undefined

  const onPressWithAnalytics = (): void => {
    if (domain) {
      sendAnalyticsEvent(WalletEventName.SendRecipientSelected, {
        domain,
      })
    }
    onPress(recipient)
  }

  const isViewOnlyWallet = recipient.type === AccountType.Readonly
  const isUnitag = recipient.isUnitag || domain === UNITAG_SUFFIX
  const isNonUnitagSubdomain = !isUnitag && domain !== undefined && domain !== ENS_SUFFIX

  return (
    <TouchableArea onPress={onPressWithAnalytics}>
      <AddressDisplay
        disableForcedWidth
        includeUnitagSuffix
        address={recipient.address}
        overrideDisplayName={isNonUnitagSubdomain && recipient.name ? recipient.name : undefined}
        showViewOnlyBadge={isViewOnlyWallet}
        size={35}
      />
    </TouchableArea>
  )
})
