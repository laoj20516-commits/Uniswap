import { useCallback, useState, useMemo } from 'react'
import { Flex, Text, TouchableArea } from 'ui/src'
import { ChainLogo } from 'components/Logo/ChainLogo'
import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { toGraphQLChain, fromGraphQLChain } from 'uniswap/src/features/chains/utils'
import { UniverseChainId, GqlChainId } from 'uniswap/src/features/chains/types'
import { isBackendSupportedChainId, isTestnetChain } from 'uniswap/src/features/chains/utils'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { Check } from 'react-feather'

interface NftChainSelectorProps {
  selectedChains: Chain[]
  onChainsChange: (chains: Chain[]) => void
}

export function NftChainSelector({ selectedChains, onChainsChange }: NftChainSelectorProps) {
  const { chains: enabledChains, isTestnetModeEnabled } = useEnabledChains()
  const [isOpen, setIsOpen] = useState(false)

  // 获取所有支持的链（转换为 GraphQL Chain 类型）
  const availableChains: Chain[] = enabledChains
    .filter((chainId) => isBackendSupportedChainId(chainId))
    .filter((chainId) => isTestnetModeEnabled || !isTestnetChain(chainId))
    .map((chainId) => toGraphQLChain(chainId))
    .filter((chain): chain is GqlChainId => chain !== null)

  const toggleChain = useCallback(
    (chain: Chain) => {
      const isSelected = selectedChains.includes(chain)
      if (isSelected) {
        // 至少保留一个链
        if (selectedChains.length > 1) {
          onChainsChange(selectedChains.filter((c) => c !== chain))
        }
      } else {
        onChainsChange([...selectedChains, chain])
      }
    },
    [selectedChains, onChainsChange],
  )

  const selectAll = useCallback(() => {
    onChainsChange(availableChains)
  }, [availableChains, onChainsChange])

  const firstSelectedChainId = useMemo((): UniverseChainId | null => {
    if (selectedChains.length === 0) {
      return null
    }
    return fromGraphQLChain(selectedChains[0])
  }, [selectedChains])

  const chainInfo = firstSelectedChainId ? getChainInfo(firstSelectedChainId) : null

  return (
    <Flex flexDirection="column" gap="$spacing8" px="$spacing16" py="$spacing8" borderBottomWidth={1} borderColor="$surface3">
      <TouchableArea onPress={() => setIsOpen(!isOpen)}>
        <Flex row alignItems="center" justifyContent="space-between">
          <Flex row alignItems="center" gap="$spacing8">
            {firstSelectedChainId && <ChainLogo chainId={firstSelectedChainId} size={20} />}
            <Text variant="body2">
              {selectedChains.length === 1
                ? chainInfo?.label
                : selectedChains.length === availableChains.length
                  ? 'All Chains'
                  : `${selectedChains.length} Chains`}
            </Text>
          </Flex>
          <Text variant="body3" color="$neutral2">
            {isOpen ? '▼' : '▶'}
          </Text>
        </Flex>
      </TouchableArea>

      {isOpen && (
        <Flex flexDirection="column" gap="$spacing4">
          <Flex row alignItems="center" justifyContent="space-between" px="$spacing8" py="$spacing4">
            <Text variant="body3" color="$neutral2">
              Select chains to filter NFTs
            </Text>
            {selectedChains.length < availableChains.length && (
              <TouchableArea onPress={selectAll}>
                <Text variant="body3" color="$accent1">
                  Select All
                </Text>
              </TouchableArea>
            )}
          </Flex>
          <Flex flexDirection="column" gap="$spacing2" maxHeight="200px" style={{ overflowY: 'auto' }}>
            {availableChains.map((chain) => {
              const chainId: UniverseChainId | null = fromGraphQLChain(chain)
              if (!chainId) {
                return null
              }
              const chainInfo = getChainInfo(chainId)
              const isSelected = selectedChains.includes(chain)
              return (
                <TouchableArea
                  key={chain}
                  onPress={() => toggleChain(chain)}
                  backgroundColor={isSelected ? '$accent2' : 'transparent'}
                  px="$spacing12"
                  py="$spacing8"
                  borderRadius="$rounded8"
                  hoverStyle={{ backgroundColor: '$accent2' }}
                >
                  <Flex row alignItems="center" justifyContent="space-between">
                    <Flex row alignItems="center" gap="$spacing8">
                      <ChainLogo chainId={chainId} size={16} />
                      <Text variant="body3">{chainInfo?.label}</Text>
                    </Flex>
                    {isSelected && <Check size={16} />}
                  </Flex>
                </TouchableArea>
              )
            })}
          </Flex>
        </Flex>
      )}
    </Flex>
  )
}

