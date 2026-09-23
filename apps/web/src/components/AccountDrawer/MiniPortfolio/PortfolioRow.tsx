import { LoadingBubble } from 'components/Tokens/loading'
import { Flex, FlexProps } from 'ui/src'
import { useMergeRefWithDomDataTestId } from 'ui/src/utils/useMergeRefWithDomDataTestId'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/** Fixed row height for Mini Portfolio Tokens tab `react-window` virtualization. */
export const PORTFOLIO_TOKEN_ROW_HEIGHT = 68

/**
 * Animated Flex hosts do not reliably surface Tamagui `testID` / `data-testid` on the DOM.
 * Mirror via {@link useMergeRefWithDomDataTestId} (same closed loop as PoolDetailsStatsButtons).
 */
export default function PortfolioRow({
  ['data-testid']: dataTestId,
  testID,
  left,
  title,
  descriptor,
  right,
  onClick,
  className,
  ...props
}: {
  'data-testid'?: string
  testID?: string
  left: React.ReactNode
  title: React.ReactNode
  descriptor?: React.ReactNode
  right?: React.ReactNode
  setIsHover?: (b: boolean) => void
  onClick?: () => void
  className?: string
} & Omit<FlexProps, 'left' | 'right'>) {
  const hostTestId =
    (typeof testID === 'string' && testID.length > 0 ? testID : undefined) ?? dataTestId
  const hostRef = useMergeRefWithDomDataTestId(undefined, hostTestId)

  return (
    <Flex
      ref={hostRef}
      testID={hostTestId}
      row
      gap="$gap12"
      height={PORTFOLIO_TOKEN_ROW_HEIGHT}
      flexGrow={1}
      px="$spacing16"
      animation="fast"
      cursor="pointer"
      alignItems="center"
      className={`portfolio-row-wrapper ${className ?? ''}`}
      onPress={onClick}
      {...props}
    >
      {left}
      <Flex alignItems="flex-start" flex={1} overflow="hidden">
        {title}
        {descriptor}
      </Flex>
      {right && <Flex alignItems="flex-end">{right}</Flex>}
    </Flex>
  )
}

function PortfolioSkeletonRow({ shrinkRight }: { shrinkRight?: boolean }) {
  return (
    <Flex
      row
      gap="$gap12"
      height={PORTFOLIO_TOKEN_ROW_HEIGHT}
      flexGrow={1}
      px="$spacing16"
      animation="fast"
      alignItems="center"
      className="portfolio-row-wrapper"
    >
      <LoadingBubble height="40px" width="40px" round />
      <Flex alignItems="center" flexGrow={1} gap="$gap4">
        <LoadingBubble height="16px" width="60px" delay="300ms" />
        <LoadingBubble height="10px" width="90px" delay="300ms" />
      </Flex>
      <Flex alignItems="flex-end" gap="$gap4">
        {shrinkRight ? (
          <LoadingBubble height="12px" width="20px" delay="600ms" />
        ) : (
          <>
            <LoadingBubble height="14px" width="70px" delay="600ms" />
            <LoadingBubble height="14px" width="50px" delay="600ms" />
          </>
        )}
      </Flex>
    </Flex>
  )
}

export function PortfolioSkeleton({ shrinkRight = false }: { shrinkRight?: boolean }) {
  return (
    <Flex data-testid={TestID.PortfolioSkeleton}>
      {Array.from({ length: 5 }).map((_, i) => (
        <PortfolioSkeletonRow shrinkRight={shrinkRight} key={`portfolio loading row${i}`} />
      ))}
    </Flex>
  )
}
