/**
 * Local DUTCH_V2 RFQ cosigner: real orderHash + recoverable cosigner.
 */

import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { BigNumber } from '@ethersproject/bignumber'
import { Wallet } from '@ethersproject/wallet'
import { UnsignedV2DutchOrder } from '@laotl5342/uniswapx-sdk'
import {
  DEFAULT_LOCAL_COSIGNER_PRIVATE_KEY,
  cosignUnsignedV2DutchOrder,
  getLocalUniswapXCosignerAddress,
  isLocalUniswapXCosignerEnabled,
} from './uniswapxLocalCosigner.js'

const CHAIN_ID = 1
const ZERO = '0x0000000000000000000000000000000000000000'

describe('uniswapxLocalCosigner', () => {
  const prevKey = process.env.UNISWAPX_LOCAL_COSIGNER_PRIVATE_KEY
  const prevFlag = process.env.UNISWAPX_LOCAL_COSIGNER

  beforeEach(() => {
    delete process.env.UNISWAPX_LOCAL_COSIGNER_PRIVATE_KEY
    delete process.env.UNISWAPX_LOCAL_COSIGNER
  })

  afterEach(() => {
    if (prevKey === undefined) {
      delete process.env.UNISWAPX_LOCAL_COSIGNER_PRIVATE_KEY
    } else {
      process.env.UNISWAPX_LOCAL_COSIGNER_PRIVATE_KEY = prevKey
    }
    if (prevFlag === undefined) {
      delete process.env.UNISWAPX_LOCAL_COSIGNER
    } else {
      process.env.UNISWAPX_LOCAL_COSIGNER = prevFlag
    }
  })

  it('should be disabled when env is unset', () => {
    expect(isLocalUniswapXCosignerEnabled()).toBe(false)
    expect(getLocalUniswapXCosignerAddress()).toBeNull()
  })

  it('should enable default Foundry #9 key when UNISWAPX_LOCAL_COSIGNER=1', () => {
    process.env.UNISWAPX_LOCAL_COSIGNER = '1'
    expect(isLocalUniswapXCosignerEnabled()).toBe(true)
    expect(getLocalUniswapXCosignerAddress()?.toLowerCase()).toBe(
      new Wallet(DEFAULT_LOCAL_COSIGNER_PRIVATE_KEY).address.toLowerCase(),
    )
  })

  it('should cosign unsigned V2 order and recover cosigner address', async () => {
    process.env.UNISWAPX_LOCAL_COSIGNER = '1'
    const cosigner = getLocalUniswapXCosignerAddress()!
    const deadline = Math.floor(Date.now() / 1000) + 3600
    const unsigned = new UnsignedV2DutchOrder(
      {
        reactor: '0x3867393cC6EA7b0414C2c3e1D9fe7cEa987Fd066',
        swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
        nonce: BigNumber.from(1),
        deadline,
        additionalValidationContract: ZERO,
        additionalValidationData: '0x',
        cosigner,
        input: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          startAmount: BigNumber.from(300_000_000),
          endAmount: BigNumber.from(300_000_000),
        },
        outputs: [
          {
            token: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
            startAmount: BigNumber.from('1000000000000000000'),
            endAmount: BigNumber.from('900000000000000000'),
            recipient: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
          },
        ],
      },
      CHAIN_ID,
    )

    const result = await cosignUnsignedV2DutchOrder(unsigned.serialize(), CHAIN_ID)
    expect(result.orderHash).toMatch(/^0x[a-fA-F0-9]{64}$/)
    expect(result.cosignerAddress.toLowerCase()).toBe(cosigner.toLowerCase())
    expect(result.encodedCosignedOrder.startsWith('0x')).toBe(true)
    expect(result.cosignature.length).toBeGreaterThan(2)
  })

  it('should reject when inner order cosigner does not match local key', async () => {
    process.env.UNISWAPX_LOCAL_COSIGNER = '1'
    const deadline = Math.floor(Date.now() / 1000) + 3600
    const unsigned = new UnsignedV2DutchOrder(
      {
        reactor: '0x3867393cC6EA7b0414C2c3e1D9fe7cEa987Fd066',
        swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
        nonce: BigNumber.from(2),
        deadline,
        additionalValidationContract: ZERO,
        additionalValidationData: '0x',
        cosigner: '0x4449Cd34d1eb1FEDCF02A1Be3834FfDe8E6A6180',
        input: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          startAmount: BigNumber.from(1),
          endAmount: BigNumber.from(1),
        },
        outputs: [
          {
            token: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
            startAmount: BigNumber.from(1),
            endAmount: BigNumber.from(1),
            recipient: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
          },
        ],
      },
      CHAIN_ID,
    )
    await expect(cosignUnsignedV2DutchOrder(unsigned.serialize(), CHAIN_ID)).rejects.toThrow(
      /does not match local cosigner/,
    )
  })
})
