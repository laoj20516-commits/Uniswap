import { ChainId, Token } from '@laotl5342/sdk-core'
import { FeeAmount, poolInitCodeHash, POOL_INIT_CODE_HASH } from '../constants.js'
import { computePoolAddress } from './computePoolAddress.js'

describe('computePoolAddress', () => {
  it('should compute the standard CREATE2 pool address when chainId is omitted', () => {
    const USDC = new Token(1, '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', 18, 'USDC', 'USD Coin')
    const DAI = new Token(1, '0x6B175474E89094C44Da98b954EedeAC495271d0F', 18, 'DAI', 'DAI Stablecoin')
    const factoryAddress = '0x1111111111111111111111111111111111111111'

    expect(computePoolAddress({ factoryAddress, fee: FeeAmount.LOW, tokenA: USDC, tokenB: DAI })).toEqual(
      '0x90B1b09A9715CaDbFD9331b3A7652B24BfBEfD32'
    )
    expect(
      computePoolAddress({ factoryAddress, fee: FeeAmount.LOW, tokenA: DAI, tokenB: USDC, chainId: ChainId.MAINNET })
    ).toEqual('0x90B1b09A9715CaDbFD9331b3A7652B24BfBEfD32')
  })

  describe('zkSync Era', () => {
    const ZKSYNC_FACTORY = '0x8FdA5a7a8dCA67BBcDd10F02Fa0649A937215422'
    const USDCE = new Token(ChainId.ZKSYNC, '0x3355df6D4c9C3035724Fd0e3914dE96A5a83aaf4', 6, 'USDC.e', 'Bridged USDC')
    const WETH = new Token(ChainId.ZKSYNC, '0x5AEa5775959fBC2557Cc8789bC1bf90A239D9a91', 18, 'WETH', 'Wrapped Ether')

    it('should match the on-chain USDC.e/WETH 0.05% pool returned by factory.getPool', () => {
      expect(
        computePoolAddress({
          factoryAddress: ZKSYNC_FACTORY,
          tokenA: WETH,
          tokenB: USDCE,
          fee: FeeAmount.LOW,
          chainId: ChainId.ZKSYNC,
        })
      ).toEqual('0x3e3dD517fEC2E70EDdba2a626422a4BA286e8c38')
    })

    it('should match the on-chain USDC.e/WETH 0.3% pool returned by factory.getPool', () => {
      expect(
        computePoolAddress({
          factoryAddress: ZKSYNC_FACTORY,
          tokenA: USDCE,
          tokenB: WETH,
          fee: FeeAmount.MEDIUM,
          chainId: ChainId.ZKSYNC,
        })
      ).toEqual('0xff577f0E828a878743Ecc5E2632cbf65ceCf17cF')
    })

    it('should use the zkSync scheme with a manually overridden bytecode hash', () => {
      expect(
        computePoolAddress({
          factoryAddress: ZKSYNC_FACTORY,
          tokenA: USDCE,
          tokenB: WETH,
          fee: FeeAmount.MEDIUM,
          chainId: ChainId.ZKSYNC,
          initCodeHashManualOverride: poolInitCodeHash(ChainId.ZKSYNC),
        })
      ).toEqual('0xff577f0E828a878743Ecc5E2632cbf65ceCf17cF')
    })

    it('should not produce the zkSync pool address when chainId is omitted', () => {
      expect(
        computePoolAddress({ factoryAddress: ZKSYNC_FACTORY, tokenA: USDCE, tokenB: WETH, fee: FeeAmount.MEDIUM })
      ).not.toEqual('0xff577f0E828a878743Ecc5E2632cbf65ceCf17cF')
    })
  })

  describe('poolInitCodeHash', () => {
    it('should return the zkSync pool bytecode hash for zkSync and the EVM init code hash otherwise', () => {
      expect(poolInitCodeHash(ChainId.ZKSYNC)).toEqual(
        '0x010013f177ea1fcbc4520f9a3ca7cd2d1d77959e05aa66484027cb38e712aeed'
      )
      expect(poolInitCodeHash(324)).toEqual(poolInitCodeHash(ChainId.ZKSYNC))
      expect(poolInitCodeHash(ChainId.MAINNET)).toEqual(POOL_INIT_CODE_HASH)
      expect(poolInitCodeHash()).toEqual(POOL_INIT_CODE_HASH)
    })
  })

  it('should encode Solana base58 mints without throwing', () => {
    const wsol = new Token(
      101,
      'So11111111111111111111111111111111111111112',
      9,
      'WSOL',
      'Wrapped SOL',
      true,
    )
    const usdc = new Token(
      101,
      'EPjFWdd5AufqSSqeM2q8j6S1hF5GkR4p6P4wLhM7PthU',
      6,
      'USDC',
      'USD Coin',
      true,
    )

    expect(() =>
      computePoolAddress({
        factoryAddress: '0x1F98431c8aD98523631AE4a59f267346ea31F984',
        tokenA: wsol,
        tokenB: usdc,
        fee: FeeAmount.HIGH,
      }),
    ).not.toThrow()
  })
})
