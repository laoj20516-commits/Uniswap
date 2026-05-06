/**
 * Integration-style unit tests: same import specifiers as production (`components/…`, `test-utils/…`),
 * full `AppTestProviders` via `renderAndFlush` (no `jest.mock` stubs for the card or hooks).
 */
import { PositionStatus, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import {
  LiquidityPositionCard,
  LiquidityPositionCardLoader,
} from 'components/Liquidity/LiquidityPositionCard'
import type { PositionInfo, V3PositionInfo } from 'components/Liquidity/types'
import { TEST_TOKEN_1, TEST_TOKEN_2, toCurrencyAmount } from 'test-utils/constants'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

function createV3PositionInfo(overrides: Partial<V3PositionInfo> = {}): V3PositionInfo {
  return {
    chainId: TEST_TOKEN_1.chainId,
    currency0Amount: toCurrencyAmount(TEST_TOKEN_1, 1),
    currency1Amount: toCurrencyAmount(TEST_TOKEN_2, 1),
    status: PositionStatus.IN_RANGE,
    version: ProtocolVersion.V3,
    poolId: '0x0000000000000000000000000000000000000001',
    tokenId: '1',
    v4hook: undefined,
    owner: '0x50EC05ADe8280758E2077fcBC08D878D4aef79C3',
    ...overrides,
  }
}

describe('LiquidityPositionCard', () => {
  it('should render LiquidityPositionCardLoader with layout shell', async () => {
    const { container } = await renderAndFlush(<LiquidityPositionCardLoader />)
    expect(container.firstChild).toBeTruthy()
    expect(container.querySelectorAll('[class]').length).toBeGreaterThan(0)
  })

  it('should render mini card with range copy when price ordering is unavailable', async () => {
    const position = createV3PositionInfo()
    await renderAndFlush(<LiquidityPositionCard liquidityPosition={position} isMiniVersion />)

    expect(screen.getByText('Full range')).toBeInTheDocument()
    expect(screen.getByText('Position')).toBeInTheDocument()
    expect(screen.getByText('Fees')).toBeInTheDocument()
  })

  it('should render full card with status from LiquidityPositionInfo', async () => {
    const position = createV3PositionInfo()
    await renderAndFlush(<LiquidityPositionCard liquidityPosition={position} />)

    expect(screen.getByText('In range')).toBeInTheDocument()
  })

  it('should render full card with out of range status', async () => {
    const position = createV3PositionInfo({ status: PositionStatus.OUT_OF_RANGE })
    await renderAndFlush(<LiquidityPositionCard liquidityPosition={position} />)
    expect(screen.getByText('Out of range')).toBeInTheDocument()
  })

  it('should render full card with closed status', async () => {
    const position = createV3PositionInfo({ status: PositionStatus.CLOSED })
    await renderAndFlush(<LiquidityPositionCard liquidityPosition={position} />)
    expect(screen.getByText('Closed')).toBeInTheDocument()
  })

  it('should render full card when disabled without crashing', async () => {
    const position = createV3PositionInfo()
    const { container } = await renderAndFlush(
      <LiquidityPositionCard liquidityPosition={position} disabled />,
    )
    expect(container.textContent).toContain('In range')
  })

  it('should render V2 position card using liquidity token metadata', async () => {
    const v2Position = {
      chainId: TEST_TOKEN_1.chainId,
      currency0Amount: toCurrencyAmount(TEST_TOKEN_1, 1),
      currency1Amount: toCurrencyAmount(TEST_TOKEN_2, 1),
      status: PositionStatus.IN_RANGE,
      version: ProtocolVersion.V2,
      poolId: '0x0000000000000000000000000000000000000002',
      tokenId: '99',
      liquidityToken: TEST_TOKEN_1,
      feeTier: undefined,
      v4hook: undefined,
      owner: undefined,
    } satisfies PositionInfo

    await renderAndFlush(<LiquidityPositionCard liquidityPosition={v2Position} isMiniVersion />)
    expect(screen.getByText('Full range')).toBeInTheDocument()
  })
})
