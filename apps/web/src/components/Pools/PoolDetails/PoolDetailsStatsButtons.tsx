import { PositionInfo } from 'components/AccountDrawer/MiniPortfolio/Pools/cache'
import useMultiChainPositions from 'components/AccountDrawer/MiniPortfolio/Pools/useMultiChainPositions'
import { Scrim } from 'components/AccountDrawer/Scrim'
import { MobileBottomBar } from 'components/NavBar/MobileBottomBar'
import { LoadingBubble } from 'components/Tokens/loading'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { gqlTokenToCurrencyInfo } from 'graphql/data/types'
import { useAccount } from 'hooks/useAccount'
import { ScrollDirection, useScroll } from 'hooks/useScroll'
import { Swap } from 'pages/Swap'
import { ReactNode, useCallback, useReducer, useState } from 'react'
import { Plus, X } from 'react-feather'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { breakpoints, zIndexes } from 'ui/src/theme'
import { Button, Flex, Spacer, styled, useIsTouchDevice, useMedia } from 'ui/src'
import { CoinConvert } from 'ui/src/components/icons/CoinConvert'
import { useMergeRefWithDomDataTestId } from 'ui/src/utils/useMergeRefWithDomDataTestId'
import {
  ProtocolVersion,
  Token,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { TokenWarningCard } from 'uniswap/src/features/tokens/TokenWarningCard'
import TokenWarningModal from 'uniswap/src/features/tokens/TokenWarningModal'
import {
  poolDetailsSwapToggleButtonTestId,
  TestID,
} from 'uniswap/src/test/fixtures/testIDs'
import { getChainUrlParam } from 'utils/chainParams'

type Maybe<T> = T | null | undefined

const PoolDetailsStatsButtonsRow = styled(Flex, {
  flexDirection: 'row',
  gap: 12,
  zIndex: 1,
  $xl: {
    gap: 8,
    bottom: 0,
    left: 0,
    m: 8,
    width: 'calc(100% - 16px)',
    backgroundColor: '$surface1',
    py: 12,
    px: 32,
    borderWidth: 1,
    borderColor: '$surface3',
    borderRadius: 20,
    zIndex: zIndexes.sticky,
    justifyContent: 'space-between',
    // RN ViewStyle 不含 `position: fixed`；`$platform-web` 会合并 Web 的合法 position（Tamagui `AddWebOnlyStyleProps`）
    '$platform-web': {
      position: 'fixed',
    },
  },
})

const TRANSITION_MEDIUM_EASE = '250ms ease'

const SwapModalWrapper = styled(Flex, {
  flexDirection: 'column',
  zIndex: 0,
  gap: 24,
  transition: `max-height ${TRANSITION_MEDIUM_EASE}`,
  variants: {
    open: {
      true: {
        visibility: 'visible',
        opacity: 1,
        maxHeight: '100vh',
        pb: 24,
      },
      false: {
        visibility: 'hidden',
        opacity: 0,
        maxHeight: 0,
        pb: 0,
      },
    },
  },
  $xl: {
    width: 'calc(100% - 16px)',
    py: 0,
    px: 12,
    pb: 12,
    borderRadius: 24,
    maxWidth: 480,
    left: '50%',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    zIndex: zIndexes.fixed,
    backgroundColor: '$surface1',
    transition: `opacity ${TRANSITION_MEDIUM_EASE}`,
    '$platform-web': {
      position: 'fixed',
    },
  },
})

interface PoolDetailsStatsButtonsProps {
  chainId?: UniverseChainId
  token0?: Token
  token1?: Token
  feeTier?: number
  protocolVersion?: ProtocolVersion
  loading?: boolean
}

interface PoolButtonProps {
  isOpen?: boolean
  icon?: JSX.Element
  onPress?: () => void
  children?: React.ReactNode
  'data-testid'?: string
}

const PoolButton = ({
  isOpen,
  icon,
  onPress,
  children,
  'data-testid': dataTestId,
}: PoolButtonProps) => {
  const mergedRef = useMergeRefWithDomDataTestId(undefined, dataTestId)

  return (
    <Button
      ref={mergedRef}
      onPress={onPress}
      icon={icon}
      variant={isOpen ? 'default' : 'branded'}
      emphasis="secondary"
    >
      {children}
    </Button>
  )
}

function findMatchingPosition(
  positions: PositionInfo[],
  token0?: Token,
  token1?: Token,
  feeTier?: number,
) {
  return positions?.find(
    (position) =>
      (position?.details.token0.toLowerCase() === token0?.address ||
        position?.details.token0.toLowerCase() === token1?.address) &&
      (position?.details.token1.toLowerCase() === token0?.address ||
        position?.details.token1.toLowerCase() === token1?.address) &&
      position?.details.fee == feeTier &&
      !position.closed,
  )
}

export function PoolDetailsStatsButtons({
  chainId,
  token0,
  token1,
  feeTier,
  protocolVersion,
  loading,
}: PoolDetailsStatsButtonsProps) {
  const account = useAccount()
  const { t } = useTranslation()
  const { positions: userOwnedPositions } = useMultiChainPositions(account.address ?? '')
  const position =
    userOwnedPositions && findMatchingPosition(userOwnedPositions, token0, token1, feeTier)
  const tokenId = position?.details.tokenId

  const navigate = useNavigate()
  const location = useLocation()
  const currencyInfo0 = token0 ? gqlTokenToCurrencyInfo(token0) : undefined
  const currencyInfo1 = token1 ? gqlTokenToCurrencyInfo(token1) : undefined
  const currency0 = currencyInfo0?.currency
  const currency1 = currencyInfo1?.currency

  const handleAddLiquidity = async () => {
    if (currency0 && currency1) {
      const currency0Address = currency0.isNative ? NATIVE_CHAIN_ID : currency0.address
      const currency1Address = currency1.isNative ? NATIVE_CHAIN_ID : currency1.address
      const chainUrlParam = getChainUrlParam(chainId ?? currency0.chainId)

      if (tokenId) {
        navigate(`/positions/${protocolVersion?.toLowerCase()}/${chainUrlParam}/${tokenId}`, {
          state: { from: location.pathname },
        })
      } else {
        const url = `/positions/create/${protocolVersion?.toLowerCase()}?currencyA=${currency0Address}&currencyB=${currency1Address}&chain=${chainUrlParam}`
        navigate(url, {
          state: { from: location.pathname },
        })
      }
    }
  }
  const [swapModalOpen, toggleSwapModalOpen] = useReducer((state) => !state, false)

  const media = useMedia()
  const screenSizeLargerThanTablet = !media.xl
  const isMobile = media.md

  const [showWarningModal, setShowWarningModal] = useState(false)
  const closeWarningModal = useCallback(() => setShowWarningModal(false), [])
  const [warningModalCurrencyInfo, setWarningModalCurrencyInfo] = useState<Maybe<CurrencyInfo>>()
  const onWarningCardCtaPressed = useCallback((currencyInfo: Maybe<CurrencyInfo>) => {
    setWarningModalCurrencyInfo(currencyInfo)
    setShowWarningModal(true)
  }, [])

  if (loading || !currency0 || !currency1) {
    return (
      <Flex
        row
        justifyContent="space-between"
        data-testid={TestID.PdpButtonsLoadingSkeleton}
        mb="$spacing12"
      >
        <LoadingBubble containerWidth="50%" width="95%" />
        <Spacer size="$spacing6" />
        <LoadingBubble containerWidth="50%" width="95%" />
      </Flex>
    )
  }

  return (
    <Flex flexDirection="column" gap="$gap24">
      <PoolButtonsWrapper isMobile={isMobile}>
        <Flex
          row
          justifyContent="center"
          gap={screenSizeLargerThanTablet ? '$spacing12' : '$spacing8'}
          width="100%"
        >
          <PoolButton
            icon={swapModalOpen ? <X size="$icon.20" /> : <CoinConvert size="$icon.20" />}
            onPress={toggleSwapModalOpen}
            isOpen={swapModalOpen}
            data-testid={poolDetailsSwapToggleButtonTestId(swapModalOpen)}
          >
            {swapModalOpen ? t('common.close') : t('common.swap')}
          </PoolButton>
          <PoolButton
            icon={<Plus size="$icon.20" />}
            onPress={handleAddLiquidity}
            data-testid={TestID.PoolDetailsAddLiquidityButton}
          >
            {t('common.addLiquidity')}
          </PoolButton>
        </Flex>
      </PoolButtonsWrapper>
      <SwapModalWrapper open={swapModalOpen} data-testid={TestID.PoolDetailsSwapModal}>
        <Swap
          syncTabToUrl={false}
          chainId={chainId}
          initialInputCurrency={currency0}
          initialOutputCurrency={currency1}
        />
        <TokenWarningCard
          currencyInfo={currencyInfo0}
          onPress={() => onWarningCardCtaPressed(currencyInfo0)}
        />
        <TokenWarningCard
          currencyInfo={currencyInfo1}
          onPress={() => onWarningCardCtaPressed(currencyInfo1)}
        />
        {warningModalCurrencyInfo && (
          // Intentionally duplicative with the TokenWarningModal in the swap component; this one only displays when user clicks "i" Info button on the TokenWarningCard
          <TokenWarningModal
            currencyInfo0={warningModalCurrencyInfo}
            isInfoOnlyWarning
            isVisible={showWarningModal}
            closeModalOnly={closeWarningModal}
            onAcknowledge={closeWarningModal}
          />
        )}
      </SwapModalWrapper>
      <Scrim
        $open={swapModalOpen && !screenSizeLargerThanTablet}
        $maxWidth={breakpoints.xl}
        $zIndex={zIndexes.sticky}
        onClick={toggleSwapModalOpen}
      />
    </Flex>
  )
}

interface PoolButtonsWrapperProps {
  children: ReactNode
  isMobile: boolean
}

function PoolButtonsWrapper({ children, isMobile }: PoolButtonsWrapperProps) {
  const isTouchDevice = useIsTouchDevice()
  const { direction: scrollDirection } = useScroll()

  // Determine wrapper component for pool buttons based on viewport size
  const Wrapper = isMobile ? MobileBottomBar : PoolDetailsStatsButtonsRow
  const wrapperProps = isMobile
    ? { hide: isTouchDevice && scrollDirection === ScrollDirection.DOWN }
    : {}

  return <Wrapper {...wrapperProps}>{children}</Wrapper>
}
