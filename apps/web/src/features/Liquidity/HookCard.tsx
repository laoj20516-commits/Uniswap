import type { ReactNode } from 'react'
import { Flex, Text } from 'ui/src'
import { Code } from 'ui/src/components/icons/Code'
import { Verified } from 'ui/src/components/icons/Verified'
import { CopyHelper } from 'theme/components/CopyHelper'
import { NetworkLogo } from 'uniswap/src/components/CurrencyLogo/NetworkLogo'
import type { UniverseChainId } from 'uniswap/src/features/chains/types'
import { isUniverseChainId } from 'uniswap/src/features/chains/types'
import { getChainLabel } from 'uniswap/src/features/chains/utils'
import { shortenAddress } from 'utilities/src/addresses'

interface HookCardProps {
  address: string
  name?: string
  chain?: string
  chainId?: UniverseChainId
  icon?: ReactNode
  verified?: boolean
  copyableAddress?: boolean
  addressEndAdornment?: ReactNode
}

export function HookCard({
  address,
  name,
  chain,
  chainId,
  icon,
  verified,
  copyableAddress,
  addressEndAdornment,
}: HookCardProps) {
  const networkLabel = chainId && isUniverseChainId(chainId) ? getChainLabel(chainId) : chain
  return (
    <Flex row alignItems="center" gap="$gap12" flex={1} minWidth={0}>
      <Flex
        alignItems="center"
        justifyContent="center"
        width={40}
        height={40}
        borderRadius="$rounded12"
        backgroundColor="$surface3"
      >
        {icon ?? <Code size="$icon.20" color="$neutral2" />}
        {chainId && isUniverseChainId(chainId) ? (
          <Flex position="absolute" bottom={-4} right={-4}>
            <NetworkLogo chainId={chainId} size={14} />
          </Flex>
        ) : null}
      </Flex>
      <Flex flex={1} minWidth={0} gap="$gap2">
        <Flex row alignItems="center" gap="$gap4">
          <Text variant="body2" color="$neutral1" numberOfLines={1}>
            {name || shortenAddress(address)}
          </Text>
          {verified ? <Verified size="$icon.16" color="$accent1" /> : null}
        </Flex>
        <Flex row alignItems="center" gap="$gap8" flexWrap="wrap">
          {networkLabel ? (
            <Text variant="body4" color="$neutral2">
              {networkLabel}
            </Text>
          ) : null}
          {name ? (
            <Text variant="body4" color="$neutral2">
              {shortenAddress(address)}
            </Text>
          ) : null}
          {copyableAddress ? (
            <Flex
              onPress={(e) => {
                e.stopPropagation()
              }}
            >
              <CopyHelper toCopy={address} iconSize={14} iconPosition="right" color="$neutral2">
                <Text variant="body4" color="$neutral2">
                  {shortenAddress(address)}
                </Text>
              </CopyHelper>
            </Flex>
          ) : null}
          {addressEndAdornment}
        </Flex>
      </Flex>
    </Flex>
  )
}
