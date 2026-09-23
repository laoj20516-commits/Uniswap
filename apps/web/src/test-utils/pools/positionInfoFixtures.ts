import { PositionStatus, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import type { PositionInfo } from 'components/Liquidity/types'
import { TEST_TOKEN_1, TEST_TOKEN_2, toCurrencyAmount } from 'test-utils/constants'

export type V2PositionInfoFixture = Extract<PositionInfo, { version: ProtocolVersion.V2 }>

export function createV2PositionInfo(
  overrides: Partial<V2PositionInfoFixture> = {},
): V2PositionInfoFixture {
  return {
    status: PositionStatus.IN_RANGE,
    version: ProtocolVersion.V2,
    chainId: TEST_TOKEN_1.chainId,
    currency0Amount: toCurrencyAmount(TEST_TOKEN_1, 1),
    currency1Amount: toCurrencyAmount(TEST_TOKEN_2, 1),
    poolId: '0xB4e16d0168e52d35CaCD2c6185b44281Ec28C9Dc',
    liquidityToken: TEST_TOKEN_1,
    feeTier: undefined,
    v4hook: undefined,
    owner: undefined,
    ...overrides,
  }
}
