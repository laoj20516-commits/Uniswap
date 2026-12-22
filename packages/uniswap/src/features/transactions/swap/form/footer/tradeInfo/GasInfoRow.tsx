import { Flex, Text } from 'ui/src'
import { Gas } from 'ui/src/components/icons/Gas'
import { Skeleton } from 'ui/src/loading/Skeleton'
import { UniswapXFee } from 'uniswap/src/components/gas/NetworkFee'
import { NetworkFeeWarning } from 'uniswap/src/features/transactions/modals/NetworkFeeWarning'
import { GasInfo } from 'uniswap/src/features/transactions/swap/form/footer/types'
import { usePriceUXEnabled } from 'uniswap/src/features/transactions/swap/hooks/usePriceUXEnabled'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { isInterface } from 'utilities/src/platform'

function NetworkFeeWarningContent({ gasInfo }: { gasInfo: GasInfo }): JSX.Element | null {
  const priceUXEnabled = usePriceUXEnabled()

  if (!gasInfo.fiatPriceFormatted) {
    return null
  }

  const color =
    gasInfo.isHighRelativeToValue && !isInterface
      ? '$statusCritical'
      : priceUXEnabled && gasInfo.isLoading
      ? '$neutral3'
      : '$neutral2' // Avoid high gas UI on interface
  const uniswapXSavings = gasInfo.uniswapXGasFeeInfo?.preSavingsGasFeeFormatted

  return uniswapXSavings ? (
    <UniswapXFee gasFee={gasInfo.fiatPriceFormatted} preSavingsGasFee={uniswapXSavings} />
  ) : (
    <>
      <Gas color={color} size="$icon.16" />
      <Text color={color} variant="body3">
        {gasInfo.fiatPriceFormatted}
      </Text>
    </>
  )
}

export function GasInfoRow({
  gasInfo,
  hidden,
}: {
  gasInfo: GasInfo
  hidden?: boolean
}): JSX.Element | null {
  const priceUXEnabled = usePriceUXEnabled()
  const meta = gasInfo.swapTxGasQueryMeta
  const showSkeletonPlaceholder =
    Boolean(meta?.isSwapTxGasSkeleton) ||
    (Boolean(gasInfo.isLoading) && !gasInfo.fiatPriceFormatted)

  if (!gasInfo.fiatPriceFormatted && !showSkeletonPlaceholder) {
    return null
  }

  const placeholderStale = Boolean(meta?.isPlaceholderData || meta?.isHookPlaceholderData)

  return (
    <Flex
      centered
      row
      animation="quick"
      enterStyle={{ opacity: 0 }}
      opacity={
        priceUXEnabled ? 1 : hidden ? 0 : gasInfo.isLoading ? 0.6 : placeholderStale ? 0.75 : 1
      }
    >
      <NetworkFeeWarning
        gasFeeHighRelativeToValue={gasInfo.isHighRelativeToValue}
        placement={isInterface ? 'top' : 'bottom'}
        tooltipTrigger={
          <Flex centered row gap="$spacing4" testID={TestID.GasInfoRow}>
            {showSkeletonPlaceholder && !gasInfo.fiatPriceFormatted ? (
              <>
                <Gas color="$neutral3" size="$icon.16" />
                <Skeleton>
                  <Flex
                    height={14}
                    width={64}
                    borderRadius="$rounded4"
                    backgroundColor="$surface3"
                  />
                </Skeleton>
              </>
            ) : (
              <NetworkFeeWarningContent gasInfo={gasInfo} />
            )}
          </Flex>
        }
        uniswapXGasFeeInfo={gasInfo.uniswapXGasFeeInfo}
        chainId={gasInfo.chainId}
      />
    </Flex>
  )
}
