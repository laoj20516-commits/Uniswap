import { NATIVE_CHAIN_ID } from 'constants/tokens'
import {
  Chain,
  TokenStandard,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { buildCurrencyKey, currencyKeyFromGraphQL } from 'utils/currencyKey'

describe('currencyKeyFromGraphQL', () => {
  it('should map explicit native standard to native key', () => {
    expect(
      currencyKeyFromGraphQL({
        chain: Chain.Ethereum,
        standard: TokenStandard.Native,
        address: null,
      }),
    ).toBe(buildCurrencyKey(1, NATIVE_CHAIN_ID))
  })

  it('should map null address to native key when standard is ERC20 (buildCurrency parity)', () => {
    expect(
      currencyKeyFromGraphQL({
        id: 'ETHEREUM:null',
        chain: Chain.Ethereum,
        standard: TokenStandard.Erc20,
        address: null,
      }),
    ).toBe(buildCurrencyKey(1, NATIVE_CHAIN_ID))
  })

  it('should map ERC20 contract address to lowercase key', () => {
    expect(
      currencyKeyFromGraphQL({
        chain: Chain.Ethereum,
        standard: TokenStandard.Erc20,
        address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      }),
    ).toBe('1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
  })

  it('should resolve contract address from chain-prefixed token id', () => {
    expect(
      currencyKeyFromGraphQL({
        id: 'ETHEREUM:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        chain: Chain.Ethereum,
        standard: TokenStandard.Erc20,
        address: null,
      }),
    ).toBe('1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
  })

  it('should map opaque id with null address to native key (buildCurrency parity)', () => {
    expect(
      currencyKeyFromGraphQL({
        id: 'opaque-id-without-colon',
        chain: Chain.Ethereum,
        standard: TokenStandard.Erc20,
        address: null,
      }),
    ).toBe(buildCurrencyKey(1, NATIVE_CHAIN_ID))
  })

  it('should throw when ERC20 address is not a valid contract', () => {
    expect(() =>
      currencyKeyFromGraphQL({
        chain: Chain.Ethereum,
        standard: TokenStandard.Erc20,
        address: 'not-a-valid-address',
      }),
    ).toThrow('Invalid contract address')
  })
})
