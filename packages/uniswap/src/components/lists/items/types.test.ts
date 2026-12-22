import { Token } from '@uniswap/sdk-core'
import {
  OnchainItemListOptionType,
  type ENSAddressOption,
  type NFTCollectionOption,
  type PoolOption,
  type TokenOption,
  type UnitagOption,
  type WalletByAddressOption,
} from 'uniswap/src/components/lists/items/types'
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { benignSafetyInfo } from 'uniswap/src/test/fixtures'
import { USDC, WETH } from 'uniswap/src/test/fixtures/lib/sdk'
import { currencyId } from 'uniswap/src/utils/currencyId'
import type { Address } from 'viem'

function currencyInfoFromSdk(token: Token): CurrencyInfo {
  return {
    currency: token,
    currencyId: currencyId(token),
    logoUrl: null,
    safetyInfo: benignSafetyInfo,
    isSpam: false,
  }
}

const SAMPLE_ADDRESS = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' as Address

describe('lists/items/types', () => {
  describe('OnchainItemListOptionType', () => {
    it('keeps string discriminators stable for list narrowing', () => {
      expect(OnchainItemListOptionType.Token).toBe('Token')
      expect(OnchainItemListOptionType.Pool).toBe('Pool')
      expect(OnchainItemListOptionType.WalletByAddress).toBe('WalletByAddress')
      expect(OnchainItemListOptionType.ENSAddress).toBe('ENSAddress')
      expect(OnchainItemListOptionType.Unitag).toBe('Unitag')
      expect(OnchainItemListOptionType.NFTCollection).toBe('NFTCollection')
    })
  })

  describe('runtime shape contracts (real sdk + fixtures, no hook mocks)', () => {
    it('TokenOption carries CurrencyInfo from sdk-core token', () => {
      const opt: TokenOption = {
        type: OnchainItemListOptionType.Token,
        currencyInfo: currencyInfoFromSdk(USDC),
        quantity: 1.5,
        balanceUSD: 100,
      }
      expect(opt.type).toBe('Token')
      expect(opt.currencyInfo.currency.symbol).toBe('USDC')
      expect(opt.currencyInfo.currency.chainId).toBe(UniverseChainId.Mainnet)
    })

    it('PoolOption references two CurrencyInfos and GraphQL protocol version', () => {
      const opt: PoolOption = {
        type: OnchainItemListOptionType.Pool,
        poolId: '0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc',
        chainId: UniverseChainId.Mainnet,
        token0CurrencyInfo: currencyInfoFromSdk(USDC),
        token1CurrencyInfo: currencyInfoFromSdk(WETH),
        protocolVersion: ProtocolVersion.V3,
        feeTier: 3000,
        tvlUSD: 1e6,
      }
      expect(opt.type).toBe('Pool')
      expect(opt.protocolVersion).toBe(ProtocolVersion.V3)
      expect(opt.token0CurrencyInfo.currencyId).toBe(currencyId(USDC))
      expect(opt.token1CurrencyInfo.currencyId).toBe(currencyId(WETH))
    })

    it('WalletByAddressOption uses viem Address', () => {
      const opt: WalletByAddressOption = {
        type: OnchainItemListOptionType.WalletByAddress,
        address: SAMPLE_ADDRESS,
        ensName: 'vitalik.eth',
      }
      expect(opt.type).toBe('WalletByAddress')
      expect(opt.address).toMatch(/^0x[a-fA-F0-9]{40}$/)
    })

    it('ENSAddressOption requires ensName', () => {
      const opt: ENSAddressOption = {
        type: OnchainItemListOptionType.ENSAddress,
        address: SAMPLE_ADDRESS,
        ensName: 'test.eth',
        primaryENSName: 'primary.eth',
      }
      expect(opt.type).toBe('ENSAddress')
      expect(opt.ensName).toBe('test.eth')
    })

    it('UnitagOption carries unitag label', () => {
      const opt: UnitagOption = {
        type: OnchainItemListOptionType.Unitag,
        address: SAMPLE_ADDRESS,
        unitag: 'alice',
      }
      expect(opt.type).toBe('Unitag')
      expect(opt.unitag).toBe('alice')
    })

    it('NFTCollectionOption pins chain, contract address, and verification flag', () => {
      const opt: NFTCollectionOption = {
        type: OnchainItemListOptionType.NFTCollection,
        chainId: UniverseChainId.Mainnet,
        address: SAMPLE_ADDRESS,
        name: 'Test Collection',
        imageUrl: null,
        isVerified: true,
      }
      expect(opt.type).toBe('NFTCollection')
      expect(opt.chainId).toBe(UniverseChainId.Mainnet)
      expect(opt.isVerified).toBe(true)
    })
  })

  describe('discriminant narrowing', () => {
    it('narrows Token vs Pool vs Wallet via type field', () => {
      const rows = [
        {
          type: OnchainItemListOptionType.Token,
          currencyInfo: currencyInfoFromSdk(USDC),
          quantity: null,
          balanceUSD: null,
        } satisfies TokenOption,
        {
          type: OnchainItemListOptionType.Pool,
          poolId: '0xpool',
          chainId: UniverseChainId.Mainnet,
          token0CurrencyInfo: currencyInfoFromSdk(USDC),
          token1CurrencyInfo: currencyInfoFromSdk(WETH),
          protocolVersion: ProtocolVersion.V2,
          feeTier: 3000,
        } satisfies PoolOption,
        {
          type: OnchainItemListOptionType.WalletByAddress,
          address: SAMPLE_ADDRESS,
        } satisfies WalletByAddressOption,
      ] as const

      const kinds = rows.map((r) => {
        switch (r.type) {
          case OnchainItemListOptionType.Token:
            return r.currencyInfo.currency.symbol
          case OnchainItemListOptionType.Pool:
            return r.poolId
          case OnchainItemListOptionType.WalletByAddress:
            return r.address.slice(0, 6)
          default:
            return 'other'
        }
      })

      expect(kinds).toEqual(['USDC', '0xpool', '0xf39F'])
    })
  })
})
