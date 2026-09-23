import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useDispatch, useSelector } from 'react-redux'
import { Flex, Image, Text, TouchableArea } from 'ui/src'
import { BRIDGING_BANNER } from 'ui/src/assets'
import { X } from 'ui/src/components/icons/X'
import { selectHasViewedBridgingBanner } from 'uniswap/src/features/behaviorHistory/selectors'
import { setHasViewedBridgingBanner } from 'uniswap/src/features/behaviorHistory/slice'

export function TokenSelectorBridgingBanner(): JSX.Element | null {
  const { t: i18nT } = useTranslation()
  const t = i18nT as (key: string) => string
  const dispatch = useDispatch()
  const hasViewed = useSelector(selectHasViewedBridgingBanner)

  const onDismiss = useCallback(() => {
    dispatch(setHasViewedBridgingBanner(true))
  }, [dispatch])

  if (hasViewed) {
    return null
  }

  return (
    <Flex
      row
      alignItems="center"
      gap="$spacing12"
      mx="$spacing16"
      my="$spacing8"
      p="$spacing12"
      borderRadius="$rounded16"
      backgroundColor="$accentSoft"
    >
      <Image source={BRIDGING_BANNER} width={40} height={40} resizeMode="contain" />
      <Flex flex={1} gap="$spacing4">
        <Text variant="subheading2" color="$neutral1">
          {t('tokens.selector.bridgingBanner.title')}
        </Text>
        <Text variant="body3" color="$neutral2">
          {t('tokens.selector.bridgingBanner.description')}
        </Text>
      </Flex>
      <TouchableArea hitSlop={8} onPress={onDismiss}>
        <X color="$neutral2" size="$icon.20" />
      </TouchableArea>
    </Flex>
  )
}
