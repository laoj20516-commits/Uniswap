import type { Token } from '@uniswap/sdk-core'
import dottedBackgroundDark from 'assets/images/dotted-grid-dark.png'
import dottedBackground from 'assets/images/dotted-grid.png'
import tokenLogo from 'assets/images/token-logo.png'
import { LP_INCENTIVES_REWARD_TOKEN } from 'components/LpIncentives/constants'
import { useLpIncentiveRewardsCard } from 'hooks/useLpIncentiveRewardsCard'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  Button,
  Flex,
  FlexLoader,
  FlexProps,
  Image,
  Skeleton,
  Text,
  TouchableArea,
  useIsDarkMode,
  useMedia,
  useShadowPropsMedium,
  useShadowPropsShort,
} from 'ui/src'
import { ArrowRight } from 'ui/src/components/icons/ArrowRight'
import { InfoCircleFilled } from 'ui/src/components/icons/InfoCircleFilled'
import { iconSizes } from 'ui/src/theme'
import { LearnMoreLink } from 'uniswap/src/components/text/LearnMoreLink'
import { InfoTooltip } from 'uniswap/src/components/tooltip/InfoTooltip'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { Trace } from 'uniswap/src/features/telemetry/Trace'
import { UniswapEventName } from 'uniswap/src/features/telemetry/events'
import { isMobileWeb } from 'utilities/src/platform'

interface LpIncentiveRewardsCardProps {
  onCollectRewards: () => void
  walletAddress?: `0x${string}`
  token?: Token
  chainIds?: number[]
  setTokenRewards: (value: string) => void
  initialHasCollectedRewards: boolean
}

function LpIncentiveRewardsCard({
  onCollectRewards,
  token = LP_INCENTIVES_REWARD_TOKEN,
  walletAddress,
  chainIds = [UniverseChainId.Mainnet as number],
  setTokenRewards,
  initialHasCollectedRewards,
}: LpIncentiveRewardsCardProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const shadowPropsShort = useShadowPropsShort()
  const shadowPropsMedium = useShadowPropsMedium()
  const isDarkMode = useIsDarkMode()
  const media = useMedia()
  const isSmallScreen = media.sm

  const {
    isLoading,
    lpIncentiveRewards,
    userHasRewards,
    isCollectButtonDisabled,
    rewardsError,
  } = useLpIncentiveRewardsCard({
    walletAddress,
    chainIds,
    token,
    initialHasCollectedRewards,
    setTokenRewards,
  })

  const renderRewardsAmount = () => {
    if (isLoading) {
      return (
        <Skeleton>
          <FlexLoader
            borderRadius="$rounded4"
            height={isSmallScreen ? 20 : 36}
            opacity={0.4}
            width={isSmallScreen ? 46 : 100}
            mb="$spacing4"
          />
        </Skeleton>
      )
    }

    if (rewardsError) {
      return (
        <Text variant={isSmallScreen ? 'subheading1' : 'heading2'} color="$neutral1">
          -
        </Text>
      )
    }

    return (
      <Text
        variant={isSmallScreen ? 'subheading1' : 'heading2'}
        color={userHasRewards ? '$accent1' : '$neutral1'}
      >
        {lpIncentiveRewards} {token.symbol}
      </Text>
    )
  }

  return (
    <Flex group cursor="default">
      <Flex
        height={isSmallScreen ? 142 : 192}
        p={isSmallScreen ? '$spacing16' : '$spacing24'}
        justifyContent="space-between"
        backgroundColor="$surface2"
        borderWidth={1}
        borderColor="$surface3"
        borderRadius="$rounded20"
        overflow="hidden"
        transition="all 0.2s ease-out"
        $group-hover={shadowPropsMedium['$platform-web'] as FlexProps}
        {...shadowPropsShort}
      >
        <Flex
          position="absolute"
          top={0}
          left={0}
          right={0}
          bottom={0}
          background={`url(${isDarkMode ? dottedBackground : dottedBackgroundDark})`}
          backgroundPosition="center"
          backgroundSize="100% 100%"
          backgroundRepeat="no-repeat"
          transition="transform 0.2s ease-out"
          $group-hover={{ transform: [{ scale: 1.2 }] }}
        />
        <Flex row justifyContent="space-between">
          <Flex width="100%" gap="$spacing2">
            <Flex row justifyContent="space-between">
              <Flex row gap="$spacing8" alignItems="center">
                {renderRewardsAmount()}
                {!rewardsError && (
                  <Image
                    src={tokenLogo}
                    width={isSmallScreen ? 24 : 28}
                    height={isSmallScreen ? 24 : 28}
                    objectFit="cover"
                  />
                )}
              </Flex>
              <Button
                emphasis="primary"
                size={isSmallScreen ? 'xxsmall' : 'small'}
                maxWidth="fit-content"
                onPress={onCollectRewards}
                borderColor={isCollectButtonDisabled ? '$neutral3' : 'unset'}
                isDisabled={isCollectButtonDisabled}
              >
                {t('pool.incentives.collectRewards')}
              </Button>
            </Flex>
            <Flex row gap="$spacing6">
              <Text variant={isSmallScreen ? 'body4' : 'body3'} color="$neutral2">
                {rewardsError
                  ? t('pool.incentives.yourRewards.error')
                  : t('pool.incentives.rewardsEarned')}
              </Text>
              {!isMobileWeb && (
                <InfoTooltip
                  placement="top"
                  trigger={
                    <TouchableArea>
                      <InfoCircleFilled color="$neutral3" size="$icon.16" />
                    </TouchableArea>
                  }
                  text={
                    <Flex gap="$spacing4">
                      <Text variant="body4" color="$neutral1">
                        {rewardsError
                          ? t('pool.incentives.yourRewards.error.description')
                          : t('pool.incentives.administeredRewards')}
                      </Text>
                      {!rewardsError && (
                        <Trace
                          logPress
                          eventOnTrigger={UniswapEventName.LpIncentiveLearnMoreCtaClicked}
                        >
                          <LearnMoreLink
                            textVariant="buttonLabel4"
                            url={uniswapUrls.helpArticleUrls.lpIncentiveInfo}
                          />
                        </Trace>
                      )}
                    </Flex>
                  }
                />
              )}
            </Flex>
          </Flex>
        </Flex>
        <Flex gap="$spacing2">
          <Trace logPress eventOnTrigger={UniswapEventName.LpIncentiveLearnMoreCtaClicked}>
            <TouchableArea
              group="item"
              row
              gap="$spacing6"
              alignItems="center"
              hoverStyle={{ opacity: 0.8 }}
              onPress={() => navigate('/explore/pools')}
              alignSelf="flex-start"
            >
              <Text variant={isSmallScreen ? 'body4' : 'body3'} color="$neutral1">
                {t('pool.incentives.uni.findMore')}
              </Text>
              <Flex animation="simple" enterStyle={{ x: 0 }} x={0} $group-item-hover={{ x: 4 }}>
                <ArrowRight
                  color="$neutral1"
                  size={isSmallScreen ? iconSizes.icon12 : iconSizes.icon16}
                />
              </Flex>
            </TouchableArea>
          </Trace>
          <Text variant={isSmallScreen ? 'body4' : 'body3'} color="$neutral2">
            {t('pool.incentives.eligible')}
          </Text>
        </Flex>
      </Flex>
    </Flex>
  )
}

export default LpIncentiveRewardsCard
