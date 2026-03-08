import { PortfolioLogo } from 'components/AccountDrawer/MiniPortfolio/PortfolioLogo'
import { DeltaArrow } from 'components/Tokens/TokenDetails/Delta'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { getTokenDetailsURL } from 'graphql/data/util'
import { useCurrency } from 'hooks/Tokens'
import { Computer } from 'pages/Landing/components/Icons'
import { PillButton } from 'pages/Landing/components/cards/PillButton'
import ValuePropCard from 'pages/Landing/components/cards/ValuePropCard'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, useMedia } from 'ui/src'
import { UNI, USDC_BASE } from 'uniswap/src/constants/tokens'
import { useTokenPromoQuery } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { toGraphQLChain } from 'uniswap/src/features/chains/utils'
import { NumberType, useFormatter } from 'utils/formatNumbers'

const primary = '#2ABDFF'

const tokens: { chainId: UniverseChainId; address: string }[] = [
  {
    chainId: UniverseChainId.Mainnet,
    address: NATIVE_CHAIN_ID,
  },
  {
    chainId: UniverseChainId.Base,
    address: USDC_BASE.address,
  },
  {
    chainId: UniverseChainId.Mainnet,
    address: UNI[UniverseChainId.Mainnet].address,
  },
  {
    chainId: UniverseChainId.Solana,
    address: NATIVE_CHAIN_ID,
  },
]

function Token({ chainId, address }: { chainId: UniverseChainId; address: string }) {
  const media = useMedia()
  const isSmallScreen = media.md

  const navigate = useNavigate()
  const { formatFiatPrice, formatDelta } = useFormatter()

  // useCurrency handles NATIVE_CHAIN_ID correctly for all chains
  // It will return the native currency (ETH, SOL, etc.) when address is NATIVE_CHAIN_ID
  const currency = useCurrency(address, chainId)

  // For GraphQL query:
  // - Native tokens (NATIVE_CHAIN_ID): pass undefined to get native currency info
  // - Regular tokens: use the token address directly
  // - Skip query if address is invalid or empty (but allow NATIVE_CHAIN_ID)
  const isNativeToken = address === NATIVE_CHAIN_ID
  const isValidAddress =
    isNativeToken ||
    (address && typeof address === 'string' && (
      address.startsWith('0x') || // EVM address
      /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address) // Solana base58 address
    ))

  const tokenPromoQuery = useTokenPromoQuery({
    variables: {
      // For native tokens, pass undefined. For valid addresses, pass the address.
      address: isNativeToken ? undefined : (isValidAddress ? address : undefined),
      chain: toGraphQLChain(chainId),
    },
    skip: !isValidAddress, // Skip if address is invalid
  })
  const price = tokenPromoQuery.data?.token?.market?.price?.value ?? 0
  const pricePercentChange = tokenPromoQuery.data?.token?.market?.pricePercentChange?.value ?? 0

  return (
    <Flex
      width="100%"
      height={72}
      overflow="hidden"
      p={16}
      pr={24}
      row
      alignItems="center"
      gap="$gap16"
      borderRadius="$rounded20"
      backgroundColor="$surface1"
      onPress={(e) => {
        e.stopPropagation()
        navigate(
          getTokenDetailsURL({
            address: address === NATIVE_CHAIN_ID ? NATIVE_CHAIN_ID : address,
            chain: toGraphQLChain(chainId),
          }),
        )
      }}
      $platform-web={{
        transition: 'background-color 125ms ease-in, transform 125ms ease-in',
      }}
      hoverStyle={{
        backgroundColor: '$surface2',
        transform: [{ scale: 1.03 }],
      }}
      $xl={{
        height: 64,
        pr: 16,
      }}
      $lg={{
        height: 56,
        pr: 16,
      }}
      $xs={{
        height: 48,
        p: 12,
        borderRadius: 16,
      }}
    >
      <PortfolioLogo
        currencies={currency ? [currency] : undefined}
        chainId={chainId}
        size={isSmallScreen ? 24 : 32}
      />
      <Flex row flex={1} justifyContent="space-between" alignItems="center" gap="$gap16" minWidth={0}>
        <Flex row flex={1} gap="$gap8" alignItems="center" overflow="hidden" minWidth={0}>
          <Text
            fontWeight="$medium"
            fontSize={24}
            lineHeight={32}
            overflow="hidden"
            whiteSpace="nowrap"
            textOverflow="ellipsis"
            color="$neutral1"
            $xl={{
              fontSize: 18,
              lineHeight: 24,
            }}
            $xs={{
              fontSize: 16,
              lineHeight: 20,
              display: 'none',
            }}
          >
            {currency?.name}
          </Text>
          <Text
            fontWeight="$medium"
            fontSize={24}
            lineHeight={32}
            color="$neutral2"
            $xl={{
              fontSize: 18,
              lineHeight: 24,
            }}
            $xs={{
              fontSize: 16,
              lineHeight: 20,
              color: '$neutral1',
            }}
          >
            {currency?.symbol}
          </Text>
        </Flex>
        <Flex row flexShrink={0} gap="$gap8" alignItems="center" style={{ minWidth: 140 }}>
          <Text
            fontWeight="$medium"
            fontSize={24}
            lineHeight={32}
            color="$neutral1"
            style={{ textAlign: 'right', minWidth: 90 }}
            $xl={{
              fontSize: 18,
              lineHeight: 24,
            }}
            $xs={{
              fontSize: 16,
              lineHeight: 20,
            }}
          >
            {formatFiatPrice({
              price,
              type: NumberType.FiatTokenPrice,
            })}
          </Text>
          <Flex
            row
            gap="$gap4"
            alignItems="center"
            justifyContent="flex-end"
            $xl={{
              display: 'none',
            }}
            $lg={{
              display: 'none',
            }}
          >
            <DeltaArrow
              delta={pricePercentChange}
              formattedDelta={formatDelta(pricePercentChange)}
            />
            <Text
              textAlign="right"
              fontSize={24}
              fontWeight="$medium"
              lineHeight={32}
              color={pricePercentChange < 0 ? '$statusCritical' : '$statusSuccess'}
              style={{ minWidth: 65 }}
              $xl={{
                fontSize: 18,
                lineHeight: 24,
              }}
              $xs={{
                fontSize: 16,
                lineHeight: 20,
              }}
            >
              {formatDelta(pricePercentChange)}
            </Text>
          </Flex>
        </Flex>
      </Flex>
    </Flex>
  )
}

export function WebappCard() {
  const { t } = useTranslation()
  return (
    <ValuePropCard
      to="/tokens/ethereum"
      minHeight={500}
      color={primary}
      $theme-dark={{
        backgroundColor: 'rgba(0, 102, 255, 0.12)',
      }}
      $theme-light={{
        backgroundColor: 'rgba(0, 102, 255, 0.04)',
      }}
      button={
        <PillButton
          color={primary}
          label={t('common.webApp')}
          icon={<Computer size="24px" fill={primary} />}
        />
      }
      titleText={t('landing.swapSimple')}
    >
      <Flex
        gap="$gap8"
        alignItems="center"
        position="absolute"
        width="100%"
        bottom={0}
        p={32}
        pb={32}
        $xl={{
          p: 24,
          pb: 32,
        }}
        $xs={{
          p: 16,
          pb: 24,
        }}
      >
        {tokens.map((token, index) => (
          <Token
            key={`tokenRow-${token.chainId}-${token.address}-${index}`}
            chainId={token.chainId}
            address={token.address}
          />
        ))}
      </Flex>
    </ValuePropCard>
  )
}
