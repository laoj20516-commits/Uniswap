import { describe, expect, it } from '@jest/globals'

import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'
import { Chain } from '../../types/chain.js'
import { TokenStandard } from '../../types/graphql.js'
import {
  ensureNativeTokensForSearchQuery,
  getGraphQLNativeTokenDisplay,
  isWrappedNativeContractAddress,
  resolveGraphQLNativeTokenInput,
  sortChainsForNativeSearch,
} from './graphqlNativeTokenDisplay.js'

const MAINNET_WETH = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'

describe('graphqlNativeTokenDisplay (frontend parity)', () => {
  it('resolveGraphQLNativeTokenInput: DEFAULT_NATIVE_ADDRESS is native', () => {
    expect(resolveGraphQLNativeTokenInput(Chain.Ethereum, DEFAULT_NATIVE_ADDRESS)).toBe(true)
    expect(resolveGraphQLNativeTokenInput(Chain.Ethereum, undefined)).toBe(true)
    expect(resolveGraphQLNativeTokenInput(Chain.Ethereum, '', undefined)).toBe(true)
    expect(resolveGraphQLNativeTokenInput(Chain.Ethereum, MAINNET_WETH)).toBe(false)
    expect(resolveGraphQLNativeTokenInput(Chain.Ethereum, MAINNET_WETH, TokenStandard.Erc20)).toBe(
      false,
    )
    expect(resolveGraphQLNativeTokenInput(Chain.Ethereum, undefined, TokenStandard.Native)).toBe(
      true,
    )
  })

  it('getGraphQLNativeTokenDisplay: mainnet is ETH + 0xeeee + NATIVE schema address', () => {
    const display = getGraphQLNativeTokenDisplay(Chain.Ethereum)
    expect(display?.symbol).toBe('ETH')
    expect(display?.name).toBe('Ethereum')
    expect(display?.lookupAddress).toBe(DEFAULT_NATIVE_ADDRESS.toLowerCase())
    expect(display?.schemaAddress).toBe(TokenStandard.Native)
  })

  it('isWrappedNativeContractAddress: distinguishes WETH from native placeholder', () => {
    expect(isWrappedNativeContractAddress(1, MAINNET_WETH)).toBe(true)
    expect(isWrappedNativeContractAddress(1, DEFAULT_NATIVE_ADDRESS)).toBe(false)
  })

  it('ensureNativeTokensForSearchQuery: eth query injects canonical mainnet native token', () => {
    const tokens = ensureNativeTokensForSearchQuery(
      'eth',
      [Chain.Ethereum],
      [
        {
          id: `${Chain.Ethereum}:${MAINNET_WETH}`,
          chain: Chain.Ethereum,
          address: MAINNET_WETH,
          symbol: 'WETH',
          __typename: 'Token',
        },
      ],
    )

    expect(tokens[0]?.chain).toBe(Chain.Ethereum)
    expect(tokens[0]?.symbol).toBe('ETH')
    expect(tokens[0]?.address).toBe(TokenStandard.Native)
    expect(tokens[0]?.standard).toBe(TokenStandard.Native)
  })

  it('ensureNativeTokensForSearchQuery: eth query on empty service result injects native', () => {
    const tokens = ensureNativeTokensForSearchQuery('eth', [Chain.Ethereum], [])

    expect(tokens.length).toBe(1)
    expect(tokens[0]?.chain).toBe(Chain.Ethereum)
    expect(tokens[0]?.symbol).toBe('ETH')
    expect(tokens[0]?.address).toBe(TokenStandard.Native)
    expect(tokens[0]?.standard).toBe(TokenStandard.Native)
  })

  it('sortChainsForNativeSearch: mainnet first for multi-chain eth injection', () => {
    const ordered = sortChainsForNativeSearch([Chain.Unichain, Chain.Ethereum, Chain.Base])
    expect(ordered).toEqual([Chain.Ethereum, Chain.Base, Chain.Unichain])

    const tokens = ensureNativeTokensForSearchQuery('eth', [Chain.Unichain, Chain.Ethereum], [])
    expect(tokens.map((t) => t.chain)).toEqual([Chain.Ethereum, Chain.Unichain])
  })
})
