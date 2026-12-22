import { InterfaceElementName, SwapEventName } from 'uniswap/src/features/telemetry/events'
import { Gas } from 'components/Icons/Gas'
import { LoadingOpacityContainer } from 'components/Loader/styled'
import { UniswapXGradient, UniswapXRouterIcon } from 'components/RouterLabel/UniswapXRouterLabel'
import { MouseoverTooltip, TooltipSize } from 'components/Tooltip'
import { GasBreakdownTooltip } from 'components/swap/GasBreakdownTooltip'
import styled from 'lib/styled-components'
import { useMultichainContext } from 'state/multichain/useMultichainContext'
import { SubmittableTrade } from 'state/routing/types'
import { isUniswapXTrade } from 'state/routing/utils'
import { ThemedText } from 'theme/components'
import { Flex } from 'ui/src'
import { chainSupportsGasEstimates } from 'uniswap/src/features/chains/utils'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { NumberType, useFormatter } from 'utils/formatNumbers'

const StyledGasIcon = styled(Gas)`
  height: 16px;
  width: 16px;
  // We apply the following to all children of the SVG in order to override the default color
  & > * {
    fill: ${({ theme }) => theme.neutral3};
  }
`

export default function GasEstimateTooltip({
  trade,
  loading,
}: {
  trade?: SubmittableTrade
  loading: boolean
}) {
  const { chainId } = useMultichainContext()
  const { formatNumber } = useFormatter()

  if (!trade || !chainId || !chainSupportsGasEstimates(chainId)) {
    return null
  }

  return (
    <MouseoverTooltip
      size={TooltipSize.Small}
      text={<GasBreakdownTooltip trade={trade} />}
      onOpen={() => {
        sendAnalyticsEvent(SwapEventName.SWAP_AUTOROUTER_VISUALIZATION_EXPANDED, {
          element: InterfaceElementName.AUTOROUTER_VISUALIZATION_ROW,
        })
      }}
      placement="right"
    >
      <LoadingOpacityContainer $loading={loading}>
        <Flex row position="relative" width="fit-content" alignItems="center" gap="$gap4">
          {isUniswapXTrade(trade) ? (
            <UniswapXRouterIcon testId={TestID.GasEstimateUniswapXIcon} />
          ) : (
            <StyledGasIcon />
          )}
          <ThemedText.BodySmall color="neutral2">
            <Flex row alignItems="center" gap="$gap8">
              {isUniswapXTrade(trade) ? (
                <UniswapXGradient>
                  <Flex style={{ fontWeight: 535 }}>
                    {formatNumber({
                      input: trade.totalGasUseEstimateUSD,
                      type: NumberType.FiatGasPrice,
                    })}
                  </Flex>
                </UniswapXGradient>
              ) : (
                <>
                  {formatNumber({
                    input: trade.totalGasUseEstimateUSD,
                    type: NumberType.FiatGasPrice,
                  })}
                </>
              )}

              {isUniswapXTrade(trade) && (trade.classicGasUseEstimateUSD ?? 0) > 0 && (
                <>
                  <s>
                    {formatNumber({
                      input: trade.classicGasUseEstimateUSD,
                      type: NumberType.FiatGasPrice,
                    })}
                  </s>
                </>
              )}
            </Flex>
          </ThemedText.BodySmall>
        </Flex>
      </LoadingOpacityContainer>
    </MouseoverTooltip>
  )
}
