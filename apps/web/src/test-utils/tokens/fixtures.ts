import {
  Chain,
  Exact,
  TokenStandard,
  TokenWebQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { createMockApolloQuerySuccess } from 'test-utils/apolloQueryTestDoubles'

/** USDC on Ethereum — matches TDP `useTokenWebQuery` / `LoadedTDPContext.tokenQuery`. */
const usdcTokenWebData: TokenWebQuery = {
  __typename: 'Query',
  token: {
    __typename: 'Token',
    id: 'VG9rZW46RVRIRVJFVU1fMHhBMGI4Njk5MWM2MjE4YjM2YzFkMTlENGEyZTlFYjBjRTM2MDZlQjQ4',
    decimals: 6,
    name: 'USD Coin',
    chain: Chain.Ethereum,
    address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    symbol: 'USDC',
    standard: TokenStandard.Erc20,
    project: {
      __typename: 'TokenProject',
      id: 'VG9rZW5Qcm9qZWN0OkVUSEVSRVVNXzB4YTBiODY5OTFjNjIxOGIzNmMxZDE5ZDRhMmU5ZWIwY2UzNjA2ZWI0OF9VU0RD',
      name: 'USD Coin',
      description:
        'USDC is a fully collateralized US dollar stablecoin. USDC is the bridge between dollars and trading on cryptocurrency exchanges. The technology behind CENTRE makes it possible to exchange value between people, businesses and financial institutions just like email between mail services and texts between SMS providers. We believe by removing artificial economic borders, we can create a more inclusive global economy.',
      homepageUrl: 'https://www.circle.com/en/usdc',
      twitterName: 'circle',
      logo: {
        __typename: 'Image',
        id: 'usdc-logo',
        url: 'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
      },
      tokens: [
        {
          __typename: 'Token',
          id: 'VG9rZW46RVRIRVJFVU1fMHhBMGI4Njk5MWM2MjE4YjM2YzFkMTlENGEyZTlFYjBjRTM2MDZlQjQ4',
          chain: Chain.Ethereum,
          address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        },
      ],
    },
  },
}

export const validTokenWebQueryResponse = createMockApolloQuerySuccess<
  TokenWebQuery,
  Exact<{ chain: Chain; address?: string }>
>(usdcTokenWebData)

/** @deprecated Use `validTokenWebQueryResponse` (TDP uses `TokenWebQuery`). */
export const validTokenProjectResponse = validTokenWebQueryResponse
