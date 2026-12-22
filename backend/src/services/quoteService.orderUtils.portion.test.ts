declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toEqual: (expected: unknown) => void
  toBeUndefined: () => void
}

import { BigNumber } from '@ethersproject/bignumber'
import {
  applyClassicPortionToDutchDecayOutputs,
  applyClassicPortionToPriorityOutputs,
} from './quoteService.orderUtils.js'
import { DEFAULT_CLASSIC_PORTION_RECIPIENT_ZERO_FEE } from './quoteService.portion.js'
import type { ClassicQuoteData } from './quoteService.types.js'

function classicBase(overrides: Partial<ClassicQuoteData> = {}): ClassicQuoteData {
  return {
    requestId: 'req',
    quoteId: 'qid',
    blockNumber: '1',
    amount: '1000000000000000000',
    amountDecimals: '18',
    quote: '1000000',
    quoteDecimals: '6',
    quoteGasAdjusted: '1000000',
    quoteGasAdjustedDecimals: '6',
    route: [],
    routeString: '',
    swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
    slippage: 0.5,
    tradeType: 'EXACT_INPUT',
    portionBips: 0,
    portionAmount: '0',
    portionRecipient: DEFAULT_CLASSIC_PORTION_RECIPIENT_ZERO_FEE,
    ...overrides,
  }
}

describe('applyClassicPortionToDutchDecayOutputs', () => {
  it('should keep a single output when classic portion is inactive', () => {
    const result = applyClassicPortionToDutchDecayOutputs({
      tokenOut: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      recipient: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      outputStartAmount: BigNumber.from('1000000'),
      outputEndAmount: BigNumber.from('990000'),
      classicQuote: classicBase(),
    })
    expect(result.outputs.length).toBe(1)
    expect(result.portionBips).toBeUndefined()
    expect(result.aggregatedOutputs.length).toBe(1)
    expect(result.aggregatedOutputs[0]?.bps).toBe(10000)
  })

  it('should split user + fee outputs and set portion fields when portion is active', () => {
    const feeRecipient = '0x1111111111111111111111111111111111111111'
    const result = applyClassicPortionToDutchDecayOutputs({
      tokenOut: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      recipient: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      outputStartAmount: BigNumber.from('1000000'),
      outputEndAmount: BigNumber.from('990000'),
      classicQuote: classicBase({
        portionBips: 25,
        portionAmount: '2500',
        portionRecipient: feeRecipient,
      }),
    })
    expect(result.outputs.length).toBe(2)
    expect(result.outputs[0]?.startAmount).toBe('997500')
    expect(result.outputs[0]?.endAmount).toBe('987525')
    expect(result.outputs[0]?.recipient).toBe('0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f')
    expect(result.outputs[1]?.startAmount).toBe('2500')
    expect(result.outputs[1]?.endAmount).toBe('2475')
    expect(result.outputs[1]?.recipient).toBe(feeRecipient)
    expect(result.portionBips).toBe(25)
    expect(result.portionAmount).toBe('2500')
    expect(result.portionRecipient).toBe(feeRecipient)
    expect(result.aggregatedOutputs.length).toBe(2)
    expect(result.aggregatedOutputs[1]?.recipient).toBe(feeRecipient)
  })
})

describe('applyClassicPortionToPriorityOutputs', () => {
  it('should split priority outputs when portion is active', () => {
    const feeRecipient = '0x1111111111111111111111111111111111111111'
    const result = applyClassicPortionToPriorityOutputs({
      tokenOut: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      recipient: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      outputAmount: BigNumber.from('1000000'),
      mpsPerPriorityFeeWei: '1',
      classicQuote: classicBase({
        portionBips: 25,
        portionAmount: '2500',
        portionRecipient: feeRecipient,
      }),
    })
    expect(result.outputs.length).toBe(2)
    expect(result.outputs[0]?.amount).toBe('997500')
    expect(result.outputs[1]?.amount).toBe('2500')
    expect(result.outputs[1]?.recipient).toBe(feeRecipient)
    expect(result.portionBips).toBe(25)
  })
})
