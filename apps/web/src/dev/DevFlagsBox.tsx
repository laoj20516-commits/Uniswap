import { MouseoverTooltip, TooltipSize } from 'components/Tooltip'
import { useModalState } from 'hooks/useModalState'
import { useContext, useEffect, useMemo, useState } from 'react'
import { Flag, Settings } from 'react-feather'
import { useDispatch } from 'react-redux'
import { ThemedText } from 'theme/components'
import { Button, Flex, useShadowPropsShort } from 'ui/src'
import { resetUniswapBehaviorHistory } from 'uniswap/src/features/behaviorHistory/slice'
import { LOCAL_STATSIG_OVERRIDES_CHANGED_EVENT } from 'uniswap/src/features/gating/localOverrideAdapterEvents'
import {
  getOverrideAdapter,
  getStatsigLocalOverridesStorageKey,
  StatsigContext,
} from 'uniswap/src/features/gating/sdk/statsig'
import { getOverrides } from 'uniswap/src/features/gating/utils'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { isBetaEnv, isDevEnv } from 'utilities/src/environment/env'
import { getLogger } from 'utilities/src/logger/logger'

const Override = (name: string, value: unknown) => {
  return (
    <ThemedText.LabelSmall key={name}>
      {name}: {JSON.stringify(value)}
    </ThemedText.LabelSmall>
  )
}

export default function DevFlagsBox() {
  const { client: statsigClient } = useContext(StatsigContext)
  const [localOverrideRevision, setLocalOverrideRevision] = useState(0)

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined
    }
    const bumpLocalOverrideRevision = (): void => {
      setLocalOverrideRevision((n) => n + 1)
    }
    const onLocalOverridesEvent = (): void => {
      bumpLocalOverrideRevision()
    }
    const onStorage = (e: StorageEvent): void => {
      if (e.storageArea !== window.localStorage) {
        return
      }
      const storageKey = getStatsigLocalOverridesStorageKey()
      if (!storageKey) {
        return
      }
      // Other tabs only; `key === null` means `localStorage.clear()`.
      if (e.key !== null && e.key !== storageKey) {
        return
      }
      getOverrideAdapter().syncFromStorage()
    }
    window.addEventListener(LOCAL_STATSIG_OVERRIDES_CHANGED_EVENT, onLocalOverridesEvent)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(LOCAL_STATSIG_OVERRIDES_CHANGED_EVENT, onLocalOverridesEvent)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const overridesData = useMemo(() => {
    void localOverrideRevision
    if (!statsigClient) {
      return { gateOverrides: [], configOverrides: [] }
    }
    try {
      return getOverrides(statsigClient)
    } catch (error) {
      getLogger().debug('DevFlagsBox', 'useMemo', 'Failed to get overrides:', error)
      return { gateOverrides: [], configOverrides: [] }
    }
  }, [statsigClient, localOverrideRevision])

  const { gateOverrides, configOverrides } = overridesData
  const shadowProps = useShadowPropsShort()

  const overrides = [...gateOverrides, ...configOverrides].map(([name, value]) =>
    Override(name, value),
  )

  const hasOverrides = overrides.some((g) => g !== null)

  const [isOpen, setIsOpen] = useState(false)
  const { toggleModal: toggleFeatureFlagsModal } = useModalState(ModalName.FeatureFlags)

  const dispatch = useDispatch()

  const onPressReset = (): void => {
    dispatch(resetUniswapBehaviorHistory())
  }

  return (
    <Flex
      $platform-web={{
        position: 'fixed',
        ...shadowProps,
      }}
      $sm={{
        bottom: 30,
      }}
      bottom="$spacing24"
      left="$spacing24"
      zIndex={Number.MAX_SAFE_INTEGER}
      p="$spacing10"
      borderWidth={1}
      borderColor="$surface3"
      borderRadius="$rounded8"
      cursor="pointer"
      backgroundColor="$surface1"
      hoverStyle={{
        backgroundColor: '$surface1Hovered',
      }}
      testID={TestID.DevFlagsBox}
      onPress={() => {
        setIsOpen((prev) => !prev)
      }}
    >
      {isOpen ? (
        <Flex row width="100%" alignItems="center" justifyContent="space-between">
          <ThemedText.SubHeader>
            {isDevEnv() && 'Local Overrides'}
            {isBetaEnv() && 'Staging Overrides'}
          </ThemedText.SubHeader>
          <MouseoverTooltip
            size={TooltipSize.Small}
            text="Protip: Set feature flags by adding '?featureFlagOverride={flag_name}' to the URL"
          >
            <Flex
              centered
              width={30}
              height={30}
              borderRadius="$rounded8"
              testID={TestID.DevFlagsSettingsToggle}
              hoverStyle={{
                backgroundColor: '$surface1Hovered',
              }}
              onPress={(e) => {
                e.stopPropagation()
                toggleFeatureFlagsModal()
              }}
            >
              <Settings width={15} height={15} />
            </Flex>
          </MouseoverTooltip>
        </Flex>
      ) : (
        <Flag />
      )}

      {isOpen &&
        (hasOverrides ? overrides : <ThemedText.LabelSmall>No overrides</ThemedText.LabelSmall>)}
      {isOpen && (
        <Button
          variant="branded"
          emphasis="secondary"
          size="small"
          onPress={onPressReset}
          mt="$spacing8"
        >
          Reset behavior history
        </Button>
      )}
    </Flex>
  )
}
