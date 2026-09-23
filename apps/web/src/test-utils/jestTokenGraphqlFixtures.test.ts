import {
  isJestStubbedGraphqlOperationBody,
  registerJestTokenGraphqlFixture,
  resolveJestGraphqlReplyBody,
} from 'test-utils/jestTokenGraphqlFixtures'
import { Chain, ProtectionResult, SafetyLevel, TokenStandard } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

describe('jestTokenGraphqlFixtures', () => {
  it('should match Landing page GraphQL operations for nock interception', () => {
    expect(
      isJestStubbedGraphqlOperationBody(
        JSON.stringify({ operationName: 'TokenPromo', variables: { chain: 'ETHEREUM' } }),
      ),
    ).toBe(true)
    expect(
      isJestStubbedGraphqlOperationBody(
        JSON.stringify({ operationName: 'DailyProtocolVolume', variables: { version: 'V2' } }),
      ),
    ).toBe(true)
    expect(
      isJestStubbedGraphqlOperationBody(JSON.stringify({ operationName: 'CollectionPromo', variables: {} })),
    ).toBe(true)
    expect(
      isJestStubbedGraphqlOperationBody(
        JSON.stringify({ operationName: 'TokenProjects', variables: { contracts: [{ chain: 'ETHEREUM' }] } }),
      ),
    ).toBe(true)
    expect(isJestStubbedGraphqlOperationBody(JSON.stringify({ operationName: 'UnknownOp' }))).toBe(false)
  })

  it('should return tokenProjects for DefaultTokenOptions / useTokenProjects', () => {
    const body = resolveJestGraphqlReplyBody(
      JSON.stringify({
        operationName: 'TokenProjects',
        variables: { contracts: [{ chain: 'ETHEREUM', address: null }] },
      }),
    )
    expect(body.data).toEqual(
      expect.objectContaining({
        tokenProjects: expect.arrayContaining([
          expect.objectContaining({
            tokens: expect.arrayContaining([
              expect.objectContaining({ symbol: 'ETH', chain: 'ETHEREUM' }),
            ]),
          }),
        ]),
      }),
    )
  })

  it('should return TokenPromo market data for Landing WebappCard and TokenCloud', () => {
    const body = resolveJestGraphqlReplyBody(
      JSON.stringify({
        operationName: 'TokenPromo',
        variables: { chain: 'ETHEREUM', address: null },
      }),
    )
    expect(body.data).toEqual(
      expect.objectContaining({
        token: expect.objectContaining({
          market: expect.objectContaining({
            price: expect.objectContaining({ value: expect.any(Number) }),
            pricePercentChange: expect.objectContaining({ value: expect.any(Number) }),
          }),
        }),
      }),
    )
  })

  it('should return historicalProtocolVolume series for Landing Stats cards', () => {
    const body = resolveJestGraphqlReplyBody(
      JSON.stringify({
        operationName: 'DailyProtocolVolume',
        variables: { version: 'V3' },
      }),
    )
    expect(body.data).toEqual({
      historicalProtocolVolume: [
        { __typename: 'TimestampedAmount', value: 1_000_000_000 },
        { __typename: 'TimestampedAmount', value: 2_000_000_000 },
        { __typename: 'TimestampedAmount', value: 500_000_000 },
      ],
    })
  })

  it('should prefer registered Token fixtures over null fallback', () => {
    registerJestTokenGraphqlFixture(
      { chain: Chain.Ethereum, address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' },
      {
        __typename: 'Token',
        id: 'fixture-usdc',
        address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        chain: Chain.Ethereum,
        decimals: 6,
        name: 'USD Coin',
        standard: TokenStandard.Erc20,
        symbol: 'USDC',
        project: {
          __typename: 'TokenProject',
          id: 'fixture-usdc-project',
          isSpam: false,
          name: 'USD Coin',
          safetyLevel: SafetyLevel.Verified,
          spamCode: 0,
          logo: { __typename: 'Image', id: 'logo', url: 'https://example.com/usdc.png' },
          tokens: [{ __typename: 'Token', chain: Chain.Ethereum, address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' }],
        },
        feeData: { __typename: 'FeeData', buyFeeBps: '0', sellFeeBps: '0' },
        protectionInfo: {
          __typename: 'ProtectionInfo',
          result: ProtectionResult.Benign,
          attackTypes: [],
          blockaidFees: { __typename: 'BlockaidFees', buy: 0, sell: 0, transfer: 0 },
        },
      },
    )

    const body = resolveJestGraphqlReplyBody(
      JSON.stringify({
        operationName: 'Token',
        variables: { chain: 'ETHEREUM', address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' },
      }),
    )
    expect(body.data).toEqual(expect.objectContaining({ token: expect.objectContaining({ symbol: 'USDC' }) }))
  })
})
