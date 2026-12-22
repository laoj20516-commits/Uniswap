import { useQuery } from '@tanstack/react-query'
import type { HookEntry } from '@uniswap/client-liquidity/dist/uniswap/liquidity/v2/types_pb'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Flex, ModalCloseIcon, ScrollView, Text, TouchableArea } from 'ui/src'
import { Check } from 'ui/src/components/icons/Check'
import { DocumentList } from 'ui/src/components/icons/DocumentList'
import { RotatableChevron } from 'ui/src/components/icons/RotatableChevron'
import { Modal } from 'uniswap/src/components/modals/Modal'
import type { UniverseChainId } from 'uniswap/src/features/chains/types'
import { isUniverseChainId } from 'uniswap/src/features/chains/types'
import { SearchTextInput } from 'uniswap/src/features/search/SearchTextInput'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { areAddressesEqual, getValidAddress } from 'uniswap/src/utils/addresses'
import { HookCard } from 'features/Liquidity/HookCard'
import { getActiveHookFlags } from 'features/Liquidity/utils/getActiveHookFlags'
import { hookRegistryQueryOptions } from 'hooks/useHookRegistryMap'

interface HookSearchModalProps {
  isOpen: boolean
  onClose: () => void
  onSelectHook: (hook: HookEntry) => void
  onSelectAddress: (address: string) => void
  chainId?: UniverseChainId
  selectedHook?: string
}

function HookRow({
  hook,
  selected,
  onSelect,
}: {
  hook: HookEntry
  selected: boolean
  onSelect: (hook: HookEntry) => void
}) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)

  const activeFlags = useMemo(() => getActiveHookFlags(hook.flags), [hook.flags])
  const hasExpandableContent = !!hook.description || activeFlags.length > 0
  const chainId = isUniverseChainId(hook.chainId) ? hook.chainId : undefined

  return (
    <Flex
      gap="$gap8"
      p="$padding12"
      borderRadius="$rounded16"
      backgroundColor="$surface2"
      borderWidth={1}
      borderColor={selected ? '$accent1' : '$surface3'}
    >
      <Flex row alignItems="center" gap="$gap8">
        <TouchableArea
          flex={1}
          onPress={hasExpandableContent ? () => setExpanded((prev) => !prev) : undefined}
        >
          <HookCard
            address={hook.address}
            name={hook.name}
            chain={hook.chain}
            chainId={chainId}
            verified={hook.verifiedSource}
            addressEndAdornment={
              hasExpandableContent ? (
                <RotatableChevron
                  direction={expanded ? 'up' : 'down'}
                  color="$neutral2"
                  width={16}
                  height={16}
                />
              ) : undefined
            }
          />
        </TouchableArea>
        {selected ? (
          <Check size="$icon.20" color="$accent1" />
        ) : (
          <Button
            size="small"
            emphasis="secondary"
            fill={false}
            testID={TestID.HookRowAddButton}
            onPress={() => onSelect(hook)}
          >
            {t('hook.search.addHookButton')}
          </Button>
        )}
      </Flex>
      {expanded && (
        <Flex gap="$gap8" px="$padding4">
          {hook.description ? (
            <Text variant="body3" color="$neutral2">
              {hook.description}
            </Text>
          ) : null}
          {activeFlags.length > 0 && (
            <Flex row flexWrap="wrap" gap="$gap8">
              {activeFlags.map((flag) => (
                <Flex
                  key={flag}
                  px="$padding8"
                  py="$padding4"
                  borderRadius="$rounded8"
                  backgroundColor="$surface3"
                >
                  <Text variant="body4" color="$neutral2">
                    {flag}
                  </Text>
                </Flex>
              ))}
            </Flex>
          )}
        </Flex>
      )}
    </Flex>
  )
}

function UnregisteredHookRow({
  address,
  chainId,
  onSelect,
}: {
  address: string
  chainId?: UniverseChainId
  onSelect: (address: string) => void
}) {
  const { t } = useTranslation()

  return (
    <Flex
      row
      alignItems="center"
      gap="$gap8"
      p="$padding12"
      borderRadius="$rounded16"
      backgroundColor="$surface2"
      borderWidth={1}
      borderColor="$surface3"
    >
      <HookCard
        address={address}
        chainId={chainId}
        icon={<DocumentList size="$icon.20" color="$neutral2" />}
        copyableAddress
      />
      <Button
        size="small"
        emphasis="secondary"
        fill={false}
        testID={TestID.HookRowAddButton}
        onPress={() => onSelect(address)}
      >
        {t('hook.search.addHookButton')}
      </Button>
    </Flex>
  )
}

export function HookSearchModal({
  isOpen,
  onClose,
  onSelectHook,
  onSelectAddress,
  chainId,
  selectedHook,
}: HookSearchModalProps) {
  const { t } = useTranslation()
  const [searchValue, setSearchValue] = useState('')

  const { data, isLoading } = useQuery(hookRegistryQueryOptions())

  const hooks = useMemo(() => {
    if (!chainId) {
      return []
    }
    const query = searchValue.trim().toLowerCase()
    return (data?.hooks ?? []).filter(
      (hook) => hook.chainId === chainId && (!query || hook.name.toLowerCase().includes(query)),
    )
  }, [data, chainId, searchValue])

  const searchedAddress = useMemo(() => {
    const trimmed = searchValue.trim()
    return getValidAddress(trimmed, true, false)
  }, [searchValue])

  const unregisteredAddress =
    searchedAddress &&
    !isLoading &&
    !hooks.some((hook) => areAddressesEqual(hook.address, searchedAddress))
      ? searchedAddress
      : undefined

  return (
    <Modal
      name={ModalName.HookSearch}
      onClose={onClose}
      isDismissible
      isModalOpen={isOpen}
      paddingX="$spacing8"
      paddingY="$spacing16"
      maxWidth={404}
    >
      <Flex width="100%" gap="$gap16" maxHeight={520}>
        <Flex row justifyContent="space-between" alignItems="center" width="100%">
          <Text variant="body2" flexGrow={1} pl="$spacing8">
            {t('hook.search.title')}
          </Text>
          <ModalCloseIcon testId="HookSearchModal-close" onClose={onClose} />
        </Flex>
        <Flex px="$spacing8">
          <SearchTextInput
            placeholder={t('hook.search.placeholder')}
            value={searchValue}
            onChangeText={setSearchValue}
          />
        </Flex>
        {isLoading ? (
          <Flex grow alignItems="center" justifyContent="center" py="$spacing24">
            <Text variant="body2" color="$neutral2">
              {t('common.loading')}
            </Text>
          </Flex>
        ) : hooks.length === 0 && !unregisteredAddress ? (
          <Flex grow alignItems="center" justifyContent="center" py="$spacing24">
            <Text variant="body2" color="$neutral2">
              {t('hook.search.empty')}
            </Text>
          </Flex>
        ) : (
          <ScrollView px="$spacing8">
            <Flex gap="$gap8" pb="$spacing12">
              {hooks.map((hook) => (
                <HookRow
                  key={`${hook.chainId}-${hook.address}`}
                  hook={hook}
                  selected={areAddressesEqual(hook.address, selectedHook)}
                  onSelect={(entry) => {
                    onSelectHook(entry)
                    onClose()
                  }}
                />
              ))}
              {unregisteredAddress && (
                <UnregisteredHookRow
                  address={unregisteredAddress}
                  chainId={chainId}
                  onSelect={(address) => {
                    onSelectAddress(address)
                    onClose()
                  }}
                />
              )}
            </Flex>
          </ScrollView>
        )}
      </Flex>
    </Modal>
  )
}
