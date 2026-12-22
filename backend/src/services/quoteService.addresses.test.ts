/**
 * Integration-style tests for quoteService.addresses — real @laotl5342/uniswapx-sdk,
 * @laotl5342/universal-router, chainAddresses, and backend/src/web/tokenlist.json (via quoteDataService).
 * No mocks of the module under test.
 */
import { describe, expect, it } from '@jest/globals'
import { getPermit2, getReactor, OrderType, PERMIT2_ADDRESS } from '@laotl5342/uniswapx-sdk'
import { areAddressesEqual } from '../test/helpers/addresses.js'
import { getUniversalRouterAddress as sdkUniversalRouter } from '@laotl5342/universal-router/constants'
import { getAddress, zeroAddress } from 'viem'

import { ChainId } from '../types/tradingApi.js'
import {
  DEFAULT_NATIVE_ADDRESS,
  getWrappedNativeAddressByChainIdSync,
} from '../constants/chainAddresses.js'
import { Chain } from '../types/chain.js'
import { isQuoteResolvableContractAddress } from '../utils/addressFormat.js'
import {
  BRIDGE_TOKEN_ADDRESS,
  getActualChainIdForWormholeToken,
  getChainAddresses,
  getChainAddressesV2,
  getChainAddressesV3,
  getSupportedChainIds,
  getUniversalRouterAddress,
  getV4ChainConfig,
  getV4PoolManagerAddress,
  getV4QuoterAddress,
  getV4RouterWithNativeAddress,
  getWrappedNativeAddress,
  isChainSupported,
  isDutchV3Enabled,
  isV4RouterConfigured,
  isV4SwapExecutable,
  NATIVE_TOKEN_ADDRESS,
} from './quoteService.addresses.js'

/** Canonical SDK values (@laotl5342/uniswapx-sdk/src/constants.ts) — regression anchors. */
const SDK_REACTORS = {
  mainnetDutch: '0x6000da47483062A0D734Ba3dc7576Ce6A0B645C4',
  arbitrumDutchV2: '0x1bd1aAdc9E230626C44a139d7E70d842749351eb',
  arbitrumDutchV3: '0xB274d5F4b833b61B340b654d600A864fB604a87c',
} as const

/** Monad mainnet USDC — packages/uniswap tokens.ts USDC_MONAD */
const USDC_MONAD = '0x754704Bc059F8C67012fEd69BC8A327a5aafb603'

function expectValidEvmContract(address: string, label: string): void {
  expect(isQuoteResolvableContractAddress(address, Chain.Ethereum)).toBe(true)
  expect(areAddressesEqual(address, zeroAddress)).toBe(false)
  expect(address).toMatch(/^0x[a-fA-F0-9]{40}$/)
  expect(label.length).toBeGreaterThan(0)
}

describe('quoteService.addresses (real SDK + repo data)', () => {
  describe('constants and chain support', () => {
    it('NATIVE_TOKEN_ADDRESS matches DEFAULT_NATIVE_ADDRESS', () => {
      expect(NATIVE_TOKEN_ADDRESS).toBe(DEFAULT_NATIVE_ADDRESS)
    })

    it('BRIDGE_TOKEN_ADDRESS is set at module load (may be undefined if bridge list omits entry)', () => {
      if (BRIDGE_TOKEN_ADDRESS == null || BRIDGE_TOKEN_ADDRESS === '') {
        expect(BRIDGE_TOKEN_ADDRESS).toBeUndefined()
        return
      }
      expect(BRIDGE_TOKEN_ADDRESS).toMatch(/^0x[a-fA-F0-9]{40}$/)
      expectValidEvmContract(BRIDGE_TOKEN_ADDRESS, 'BRIDGE_TOKEN_ADDRESS')
    })

    it('getSupportedChainIds includes Arbitrum and Monad mainnet 143', () => {
      const ids = getSupportedChainIds().map((id) => id as number)
      expect(ids).toContain(ChainId._42161)
      expect(ids).toContain(ChainId._143)
      expect(ids).toContain(ChainId._1)
    })

    it('isChainSupported rejects invalid ids', () => {
      expect(isChainSupported(ChainId._42161)).toBe(true)
      expect(isChainSupported(0)).toBe(false)
      expect(isChainSupported(-1)).toBe(false)
      expect(isChainSupported(999_999_999)).toBe(false)
    })
  })

  describe('getChainAddresses (V1)', () => {
    it('Ethereum: Permit2 and Dutch reactor match SDK (non-zero)', async () => {
      const { permit2Address, reactor } = await getChainAddresses(ChainId._1)
      expect(areAddressesEqual(permit2Address, PERMIT2_ADDRESS)).toBe(true)
      expect(areAddressesEqual(reactor, getReactor(1, OrderType.Dutch))).toBe(true)
      expectValidEvmContract(permit2Address, 'permit2')
      expectValidEvmContract(reactor, 'reactor')
    })

    it('Arbitrum 42161: reactor is not 0x0 — falls through to Dutch_V3 when Dutch is unset', async () => {
      const { permit2Address, reactor } = await getChainAddresses(ChainId._42161)
      expect(areAddressesEqual(permit2Address, getPermit2(42161))).toBe(true)
      expect(areAddressesEqual(reactor, SDK_REACTORS.arbitrumDutchV3)).toBe(true)
      expect(areAddressesEqual(reactor, zeroAddress)).toBe(false)
      expect(areAddressesEqual(getReactor(42161, OrderType.Dutch), zeroAddress)).toBe(true)
    })

    it('chainId 143 (Monad) resolves without tokenAddress', async () => {
      const { permit2Address, reactor } = await getChainAddresses(ChainId._143)
      expectValidEvmContract(permit2Address, 'permit2')
      expect(reactor).toMatch(/^0x[a-fA-F0-9]{40}$/)
    })

    it('unsupported chain throws', async () => {
      await expect(getChainAddresses(999_999_999)).rejects.toThrow(/Unsupported chain ID/i)
    })
  })

  describe('getChainAddressesV2', () => {
    it('Arbitrum: reactor is Dutch_V2 from SDK', async () => {
      const { permit2Address, reactor, cosigner } = await getChainAddressesV2(ChainId._42161)
      expect(areAddressesEqual(permit2Address, getPermit2(42161))).toBe(true)
      expect(areAddressesEqual(reactor, SDK_REACTORS.arbitrumDutchV2)).toBe(true)
      expect(areAddressesEqual(reactor, getReactor(42161, OrderType.Dutch_V2))).toBe(true)
      expect(cosigner).toMatch(/^0x[a-fA-F0-9]{40}$/)
      expectValidEvmContract(reactor, 'reactor')
    })

    it('Ethereum: reactor is mainnet Dutch_V2', async () => {
      const { reactor } = await getChainAddressesV2(ChainId._1)
      expect(areAddressesEqual(reactor, getReactor(1, OrderType.Dutch_V2))).toBe(true)
      expectValidEvmContract(reactor, 'reactor')
    })

    it('should use local cosigner address when UNISWAPX_LOCAL_COSIGNER=1 (DUTCH_V2 closed loop)', async () => {
      const prev = process.env.UNISWAPX_LOCAL_COSIGNER
      process.env.UNISWAPX_LOCAL_COSIGNER = '1'
      try {
        const { getLocalUniswapXCosignerAddress } = await import('./uniswapxLocalCosigner.js')
        const local = getLocalUniswapXCosignerAddress()
        expect(local).toBeTruthy()
        const { cosigner } = await getChainAddressesV2(ChainId._1)
        expect(areAddressesEqual(cosigner, local!)).toBe(true)
      } finally {
        if (prev === undefined) {
          delete process.env.UNISWAPX_LOCAL_COSIGNER
        } else {
          process.env.UNISWAPX_LOCAL_COSIGNER = prev
        }
      }
    })
  })

  describe('getChainAddressesV3', () => {
    it('Arbitrum: V3 uses Dutch_V3 reactor, not V1 zero placeholder', async () => {
      const v1 = await getChainAddresses(ChainId._42161)
      const v3 = await getChainAddressesV3(ChainId._42161)

      expect(areAddressesEqual(v3.permit2Address, v1.permit2Address)).toBe(true)
      expect(areAddressesEqual(v3.reactor, SDK_REACTORS.arbitrumDutchV3)).toBe(true)
      expect(areAddressesEqual(v3.reactor, getReactor(42161, OrderType.Dutch_V3))).toBe(true)
      expectValidEvmContract(v3.reactor, 'reactor')
    })

    it('chainId 143 (Monad) resolves without tokenAddress', async () => {
      const { permit2Address, reactor } = await getChainAddressesV3(ChainId._143)
      expectValidEvmContract(permit2Address, 'permit2')
      expect(reactor).toMatch(/^0x[a-fA-F0-9]{40}$/)
    })
  })

  describe('isDutchV3Enabled', () => {
    it('Arbitrum enabled by default', async () => {
      expect(await isDutchV3Enabled(ChainId._42161)).toBe(true)
      expect(await isDutchV3Enabled(42161)).toBe(true)
    })

    it('Arbitrum can be explicitly disabled', async () => {
      expect(await isDutchV3Enabled(ChainId._42161, false)).toBe(false)
    })

    it('Ethereum off unless flag true', async () => {
      expect(await isDutchV3Enabled(ChainId._1)).toBe(false)
      expect(await isDutchV3Enabled(ChainId._1, true)).toBe(true)
    })
  })

  describe('getWrappedNativeAddress', () => {
    it('Arbitrum WETH matches chainAddresses', async () => {
      const addr = await getWrappedNativeAddress(ChainId._42161)
      expect(addr).not.toBeNull()
      expect(areAddressesEqual(addr!, getWrappedNativeAddressByChainIdSync(ChainId._42161))).toBe(
        true,
      )
      expect(areAddressesEqual(addr!, '0x82af49447d8a07e3bd95bd0d56f35241523fbab1')).toBe(true)
    })

    it('MegaETH WETH matches chainAddresses OP Stack predeploy', async () => {
      const addr = await getWrappedNativeAddress(ChainId._4326)
      expect(addr).not.toBeNull()
      expect(areAddressesEqual(addr!, getWrappedNativeAddressByChainIdSync(ChainId._4326))).toBe(
        true,
      )
      expect(areAddressesEqual(addr!, '0x4200000000000000000000000000000000000006')).toBe(true)
    })

    it('chainId 143 (Monad) returns WMON without tokenAddress', async () => {
      const addr = await getWrappedNativeAddress(ChainId._143)
      expect(addr).not.toBeNull()
      expect(areAddressesEqual(addr!, '0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A')).toBe(true)
      expect(areAddressesEqual(addr!, getWrappedNativeAddressByChainIdSync(ChainId._143))).toBe(true)
    })
  })

  describe('getActualChainIdForWormholeToken', () => {
    it('returns null without tokenAddress', async () => {
      expect(await getActualChainIdForWormholeToken()).toBeNull()
      expect(await getActualChainIdForWormholeToken('')).toBeNull()
    })

    it('returns null for unknown token address', async () => {
      expect(
        await getActualChainIdForWormholeToken('0x0000000000000000000000000000000000000001'),
      ).toBeNull()
    })

    it('always returns null — 143 is Monad mainnet, not a Wormhole virtual chain', async () => {
      expect(await getActualChainIdForWormholeToken(USDC_MONAD)).toBeNull()
    })
  })

  describe('Uniswap v4 addresses', () => {
    it('mainnet embeds sdk-core v4Quoter by default', () => {
      const cfg = getV4ChainConfig(1)
      expect(cfg).not.toBeNull()
      expect(areAddressesEqual(cfg!.quoter!, '0x52f0e24d1c21c8a0cb1e5a5dd6198556bd9e1203')).toBe(true)
      expect(areAddressesEqual(getV4QuoterAddress(1)!, cfg!.quoter!)).toBe(true)
    })

    it('Arbitrum poolManager and weth9 match embedded config', () => {
      const cfg = getV4ChainConfig(42161)
      expect(cfg).not.toBeNull()
      expect(areAddressesEqual(cfg!.poolManager, '0x360e68faccca8ca495c1b759fd9eee466db9fb32')).toBe(
        true,
      )
      expect(areAddressesEqual(cfg!.weth9, '0x82af49447d8a07e3bd95bd0d56f35241523fbab1')).toBe(true)
      expect(areAddressesEqual(getV4PoolManagerAddress(42161)!, cfg!.poolManager)).toBe(true)
    })

    it('unknown chain returns null v4 config', () => {
      expect(getV4ChainConfig(999_999_999)).toBeNull()
      expect(getV4PoolManagerAddress(999_999_999)).toBeNull()
      expect(getV4QuoterAddress(999_999_999)).toBeNull()
      expect(getV4RouterWithNativeAddress(999_999_999)).toBeNull()
      expect(isV4RouterConfigured(999_999_999)).toBe(false)
      expect(isV4SwapExecutable(999_999_999)).toBe(false)
    })

    it('mainnet V4 swaps are executable via Universal Router (production V4_SWAP)', () => {
      expect(getV4RouterWithNativeAddress(1)).toBeNull()
      expect(isV4SwapExecutable(1)).toBe(true)
      expect(isV4RouterConfigured(1)).toBe(true)
      expect(getUniversalRouterAddress(1, '2.0')).toBeTruthy()
    })
  })

  describe('getUniversalRouterAddress re-export', () => {
    it('matches @laotl5342/universal-router deploy-addresses for Arbitrum', () => {
      const v12 = getUniversalRouterAddress(42161, '1.2')
      const v20 = getUniversalRouterAddress(42161, '2.0')
      expect(v12).toBe(sdkUniversalRouter(42161, '1.2'))
      expect(v20).toBe(sdkUniversalRouter(42161, '2.0'))
      expectValidEvmContract(v12!, 'ur-1.2')
      expectValidEvmContract(v20!, 'ur-2.0')
      expect(getAddress(v12!)).toBe(getAddress(sdkUniversalRouter(42161, '1.2')!))
    })
  })

  describe('cross-version consistency on Arbitrum', () => {
    it('V1/V2/V3 share the same Permit2; reactors differ by design', async () => {
      const v1 = await getChainAddresses(ChainId._42161)
      const v2 = await getChainAddressesV2(ChainId._42161)
      const v3 = await getChainAddressesV3(ChainId._42161)

      expect(areAddressesEqual(v2.permit2Address, v1.permit2Address)).toBe(true)
      expect(areAddressesEqual(v3.permit2Address, v1.permit2Address)).toBe(true)

      expect(areAddressesEqual(v1.reactor, SDK_REACTORS.arbitrumDutchV3)).toBe(true)
      expect(areAddressesEqual(v2.reactor, SDK_REACTORS.arbitrumDutchV2)).toBe(true)
      expect(areAddressesEqual(v3.reactor, SDK_REACTORS.arbitrumDutchV3)).toBe(true)

      expect(v1.reactor).not.toBe(v2.reactor)
    })
  })
})
