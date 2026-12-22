/**
 * Static-call `NFTDescriptor` on Hardhat and compare with `@laotl5342/v3-sdk`
 * (`fixedPointToDecimalStringLikeNftDescriptor` / `tickToDecimalStringLikeNftDescriptor`).
 *
 * **Dependency graph (Turbo):** do not add `@laotl5342/v3-sdk` to `v3-periphery/package.json`.
 * `v3-sdk` already depends on `v3-periphery` (ABIs); a reverse edge creates a cycle. Imports resolve via
 * hoisted `node_modules` + package `exports.require` → `dist/index.cjs`, and types via
 * workspace `paths` → `packages/v3-sdk/dist/index.d.ts` (see `config/tsconfig/workspace-packages.json`;
 * `baseUrl` in `packages/v3-periphery/tsconfig.json`).
 * Run `turbo run @laotl5342/v3-periphery#test` so `@laotl5342/v3-sdk#build` runs first.
 */
import type { SignerWithAddress } from '@nomiclabs/hardhat-ethers/signers'
import { BigNumber } from 'ethers'
import { ethers } from 'hardhat'
import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import JSBI from 'jsbi'
import {
  fixedPointToDecimalStringLikeNftDescriptor,
  tickToDecimalStringLikeNftDescriptor,
} from '@laotl5342/v3-sdk'
import { expect } from './shared/expect'
import { encodePriceSqrt } from './shared/encodePriceSqrt'
import { FeeAmount, TICK_SPACINGS } from './shared/constants'
import { getMaxTick, getMinTick } from './shared/ticks'
import type { Fixture } from './shared/fixtureTypes'
import type { NFTDescriptorTest } from '../typechain'

describe('NFTDescriptor ↔ @laotl5342/v3-sdk parity (Hardhat staticcall)', () => {
  let wallets: SignerWithAddress[]

  const nftDescriptorFixture: Fixture<{
    nftDescriptor: NFTDescriptorTest
  }> = async () => {
    const nftDescriptorLibraryFactory = await ethers.getContractFactory('NFTDescriptor')
    const nftDescriptorLibrary = await nftDescriptorLibraryFactory.deploy()

    const NFTDescriptorFactory = await ethers.getContractFactory('NFTDescriptorTest', {
      libraries: {
        NFTDescriptor: nftDescriptorLibrary.address,
      },
    })
    const nftDescriptor = (await NFTDescriptorFactory.deploy()) as NFTDescriptorTest
    return { nftDescriptor }
  }

  let nftDescriptor: NFTDescriptorTest

  before('get signers', async () => {
    wallets = await ethers.getSigners()
    void wallets
  })

  beforeEach('load fixture', async () => {
    ;({ nftDescriptor } = await loadFixture(nftDescriptorFixture))
  })

  function toJsbiSqrt(x: { toString(): string }): JSBI {
    return JSBI.BigInt(x.toString())
  }

  describe('#fixedPointToDecimalString', () => {
    it('matches TS for representative ratios (18/18)', async () => {
      const cases: Array<{ ratio: ReturnType<typeof encodePriceSqrt>; out: string }> = [
        { ratio: encodePriceSqrt(42026, 1), out: '42026' },
        { ratio: encodePriceSqrt(12087, 10), out: '1208.7' },
        { ratio: encodePriceSqrt(1, 1), out: '1.0000' },
        { ratio: encodePriceSqrt(12345, 100000), out: '0.12345' },
        {
          ratio: encodePriceSqrt(39000, BigNumber.from(10).pow(43)),
          out: '0.0000000000000000000000000000000000000029387',
        },
      ]
      for (const { ratio, out } of cases) {
        const onChain = await nftDescriptor.fixedPointToDecimalString(ratio, 18, 18)
        const ts = fixedPointToDecimalStringLikeNftDescriptor(toJsbiSqrt(ratio), 18, 18)
        expect(onChain, `chain ${out}`).to.eq(out)
        expect(ts, `ts ${out}`).to.eq(out)
        expect(ts).to.eq(onChain)
      }
    })

    it('matches TS for decimal-adjusted 18/16 and 10/20 paths', async () => {
      const r1 = encodePriceSqrt(1, 1)
      const c1 = await nftDescriptor.fixedPointToDecimalString(r1, 18, 16)
      const t1 = fixedPointToDecimalStringLikeNftDescriptor(toJsbiSqrt(r1), 18, 16)
      expect(t1).to.eq(c1)

      const low = encodePriceSqrt(88498, BigNumber.from(10).pow(35))
      const c2 = await nftDescriptor.fixedPointToDecimalString(low, 10, 20)
      const t2 = fixedPointToDecimalStringLikeNftDescriptor(toJsbiSqrt(low), 10, 20)
      expect(t2).to.eq(c2)
    })
  })

  describe('#tickToDecimalString', () => {
    it('matches TS for MIN/MAX-aligned ticks and in-range ticks', async () => {
      const ts200 = TICK_SPACINGS[FeeAmount.HIGH]
      const min200 = getMinTick(ts200)
      const max200 = getMaxTick(ts200)

      const cases: Array<{ tick: number; spacing: number; flip: boolean; d0: number; d1: number }> = [
        { tick: min200, spacing: ts200, flip: false, d0: 18, d1: 18 },
        { tick: max200, spacing: ts200, flip: false, d0: 18, d1: 18 },
        { tick: 0, spacing: ts200, flip: false, d0: 18, d1: 18 },
        { tick: 10, spacing: ts200, flip: false, d0: 18, d1: 18 },
        { tick: 10, spacing: ts200, flip: true, d0: 18, d1: 18 },
        { tick: -1, spacing: TICK_SPACINGS[FeeAmount.MEDIUM], flip: false, d0: 18, d1: 18 },
      ]

      for (const row of cases) {
        const onChain = await nftDescriptor.tickToDecimalString(
          row.tick,
          row.spacing,
          row.d0,
          row.d1,
          row.flip,
        )
        const ts = tickToDecimalStringLikeNftDescriptor(
          row.tick,
          row.spacing,
          row.d0,
          row.d1,
          row.flip,
        )
        expect(ts).to.eq(onChain)
      }
    })
  })
})
