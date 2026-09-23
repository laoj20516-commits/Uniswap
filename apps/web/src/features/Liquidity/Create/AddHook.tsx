import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { useCallback, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Flex, Text, TouchableArea } from 'ui/src'
import { Search } from 'ui/src/components/icons/Search'
import { X } from 'ui/src/components/icons/X'
import type { UniverseChainId } from 'uniswap/src/features/chains/types'
import { isUniverseChainId } from 'uniswap/src/features/chains/types'
import { ElementName } from 'uniswap/src/features/telemetry/constants'
import Trace from 'uniswap/src/features/telemetry/Trace'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { useLiquidityUrlState } from 'features/Liquidity/Create/hooks/useLiquidityUrlState'
import { HookCard } from 'features/Liquidity/HookCard'
import { getHookRegistryKey, useHookRegistryMap } from 'hooks/useHookRegistryMap'
import { useCreateLiquidityContext } from 'pages/CreatePosition/CreateLiquidityContextProvider'
import { DEFAULT_POSITION_STATE } from 'pages/Pool/Positions/create/types'

export function AddHook() {
  const { t } = useTranslation()

  const { hook: initialHook } = useLiquidityUrlState()
  const {
    positionState: { hook, protocolVersion },
    currencies,
    setPositionState,
    setHookSearchModalOpen,
    selectedHookEntry,
    setSelectedHookEntry,
  } = useCreateLiquidityContext()
  const rawChainId = currencies.display.TOKEN0?.chainId ?? currencies.display.TOKEN1?.chainId
  const chainId = isUniverseChainId(rawChainId) ? (rawChainId as UniverseChainId) : undefined

  const hookRegistryMap = useHookRegistryMap({ enabled: !!hook || !!initialHook })
  const registryHookEntry =
    hook && chainId ? hookRegistryMap?.get(getHookRegistryKey({ chainId, hookAddress: hook })) : undefined
  const hookEntry = selectedHookEntry ?? registryHookEntry

  useEffect(() => {
    if (initialHook && protocolVersion === ProtocolVersion.V4) {
      setPositionState((state) => ({
        ...state,
        hook: initialHook,
      }))
    }
  }, [initialHook, protocolVersion, setPositionState])

  const onClearHook = useCallback(() => {
    setSelectedHookEntry(undefined)
    setPositionState((state) => ({
      ...state,
      hook: undefined,
      userApprovedHook: undefined,
      fee: DEFAULT_POSITION_STATE.fee,
    }))
  }, [setSelectedHookEntry, setPositionState])

  if (hook) {
    return (
      <Flex row alignItems="center" gap="$gap8">
        <TouchableArea flex={1} onPress={() => setHookSearchModalOpen(true)}>
          <HookCard
            address={hook}
            name={hookEntry?.name}
            chain={hookEntry?.chain}
            chainId={chainId}
            verified={hookEntry?.verifiedSource}
          />
        </TouchableArea>
        <TouchableArea
          testID={TestID.HookClearButton}
          onPress={(e) => {
            e.preventDefault()
            onClearHook()
          }}
        >
          <X size="$icon.20" color="$neutral2" />
        </TouchableArea>
      </Flex>
    )
  }

  return (
    <Flex gap="$gap8">
      <Flex row alignItems="flex-start" justifyContent="space-between" gap="$gap12">
        <Flex flex={1} gap="$gap4">
          <Flex row alignItems="center" gap="$gap8">
            <Text variant="subheading1">{t('position.addHook')}</Text>
            <Text variant="body3" color="$neutral2">
              {t('common.optional')}
            </Text>
          </Flex>
          <Text variant="body3" color="$neutral2">
            {t('position.addHook.subtitle')}
          </Text>
        </Flex>
        <Trace logPress element={ElementName.AddHook}>
          <Button
            size="small"
            emphasis="secondary"
            fill={false}
            icon={<Search size="$icon.16" />}
            testID={TestID.HookSelectButton}
            onPress={() => setHookSearchModalOpen(true)}
          >
            {t('common.button.search')}
          </Button>
        </Trace>
      </Flex>
    </Flex>
  )
}
