import { BigNumber } from '@ethersproject/bignumber'
import { Currency, WETH9 } from '@uniswap/sdk-core'
import { FeeAmount, Pool, Position } from '@laotl5342/v3-sdk'
import { PoolStat } from 'state/explore/types'
import {
  createMockPoolDataSuccess,
  createMockPoolTokenUsdc,
  createMockPoolTokenWeth,
  createMockUsdcWethPoolData,
  USDC_WETH_POOL_ADDRESS,
} from 'test-utils/poolDataTestDoubles'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

export const validParams = {
  poolAddress: USDC_WETH_POOL_ADDRESS,
  chainName: 'ethereum',
}

export const validBEPoolToken0 = createMockPoolTokenUsdc()
export const validRestPoolToken0 = validBEPoolToken0 as unknown as PoolStat['token0']

export const validUSDCCurrency = {
  isNative: false,
  isToken: true,
  name: 'USDCoin',
  address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  symbol: 'USDC',
  decimals: 6,
  chainId: 1,
  logoURI:
    'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
  _checksummedAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  _tags: null,
  wrapped: validBEPoolToken0,
} as unknown as Currency

export const validBEPoolToken1 = createMockPoolTokenWeth()
export const validRestPoolToken1 = validBEPoolToken1 as unknown as PoolStat['token0']

export const owner = '0xf5b6bb25f5beaea03dd014c6ef9fa9f3926bf36c'

const pool = new Pool(
  USDC_MAINNET,
  WETH9[UniverseChainId.Mainnet],
  FeeAmount.MEDIUM,
  '1851127709498178402383049949138810',
  '7076437181775065414',
  201189,
)

const position = new Position({
  pool,
  liquidity: 1341008833950736,
  tickLower: 200040,
  tickUpper: 202560,
})
const details = {
  nonce: BigNumber.from('0'),
  tokenId: BigNumber.from('0'),
  operator: '0x0',
  token0: USDC_MAINNET.address,
  token1: WETH9[UniverseChainId.Mainnet].address,
  fee: FeeAmount.MEDIUM,
  tickLower: -100,
  tickUpper: 100,
  liquidity: BigNumber.from('9000'),
  feeGrowthInside0LastX128: BigNumber.from('0'),
  feeGrowthInside1LastX128: BigNumber.from('0'),
  tokensOwed0: BigNumber.from('0'),
  tokensOwed1: BigNumber.from('0'),
}
export const useMultiChainPositionsReturnValue = {
  positions: [
    {
      owner,
      chainId: UniverseChainId.Mainnet,
      position,
      pool,
      details,
      inRange: true,
      closed: false,
    },
  ],
  loading: false,
}

export const usdcWethPoolAddress = USDC_WETH_POOL_ADDRESS

/** Full-field `usePoolData` success double (production `PoolData` shape). */
export const validPoolDataResponse = createMockPoolDataSuccess(createMockUsdcWethPoolData())
