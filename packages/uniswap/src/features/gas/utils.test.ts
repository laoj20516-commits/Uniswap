import { CurrencyAmount } from '@uniswap/sdk-core'
import {
  applyNativeTokenPercentageBuffer,
  combineSequentialGasFeeResults,
  hasSufficientFundsIncludingGas,
} from 'uniswap/src/features/gas/utils'
import { DAI, MAINNET_CURRENCY } from 'uniswap/src/test/fixtures'

const ZERO_ETH = CurrencyAmount.fromRawAmount(MAINNET_CURRENCY, 0)
const ONE_ETH = CurrencyAmount.fromRawAmount(MAINNET_CURRENCY, 1e18)
const TEN_ETH = ONE_ETH.multiply(10)

describe(applyNativeTokenPercentageBuffer, () => {
  it('returns undefined if no currency amount is provided', () => {
    expect(applyNativeTokenPercentageBuffer(undefined, 10)).toBeUndefined()
  })

  it('takes a percentage and returns the remaining amount', () => {
    expect(applyNativeTokenPercentageBuffer(ONE_ETH, 10)?.quotient.toString()).toEqual(
      '900000000000000000',
    )
  })

  it('handles decimal based percentage buffers', () => {
    expect(applyNativeTokenPercentageBuffer(ONE_ETH, 1.5)?.quotient.toString()).toEqual(
      '985000000000000000',
    )
  })

  it('returns the original amount if no percentage is provided', () => {
    expect(applyNativeTokenPercentageBuffer(ONE_ETH, 0)?.quotient.toString()).toEqual(
      '1000000000000000000',
    )
  })

  it('returns the original amount if the currency is not native', () => {
    expect(
      applyNativeTokenPercentageBuffer(
        CurrencyAmount.fromRawAmount(DAI, '100000000'),
        10,
      )?.quotient.toString(),
    ).toEqual('100000000')
  })
})

describe(hasSufficientFundsIncludingGas, () => {
  it('correctly returns when there is enough for gas with no tx value', () => {
    const mockParams = {
      transactionAmount: undefined,
      gasFee: '1000',
      nativeCurrencyBalance: ONE_ETH,
    }

    expect(hasSufficientFundsIncludingGas(mockParams)).toBe(true)
  })

  it('correctly returns when there is enough for gas even with tx value', () => {
    const mockParams = {
      transactionAmount: ONE_ETH,
      gasFee: '1000',
      nativeCurrencyBalance: TEN_ETH,
    }

    expect(hasSufficientFundsIncludingGas(mockParams)).toBe(true)
  })

  it('correctly returns when there is not enough gas with no tx value', () => {
    const mockParams = {
      transactionAmount: undefined,
      gasFee: '1000',
      nativeCurrencyBalance: ZERO_ETH,
    }

    expect(hasSufficientFundsIncludingGas(mockParams)).toBe(false)
  })

  it('correctly returns when there is not enough gas with a tx value', () => {
    const mockParams = {
      transactionAmount: ONE_ETH,
      gasFee: '1000',
      nativeCurrencyBalance: ZERO_ETH,
    }

    expect(hasSufficientFundsIncludingGas(mockParams)).toBe(false)
  })
})

describe(combineSequentialGasFeeResults.name, () => {
  it('sums values when every result is ready with params', () => {
    const combined = combineSequentialGasFeeResults([
      {
        value: '100',
        displayValue: '10',
        params: { gasLimit: '21000', gasPrice: '1' },
        isLoading: false,
        error: null,
      },
      {
        value: '200',
        displayValue: '20',
        params: { gasLimit: '30000', gasPrice: '1' },
        isLoading: false,
        error: null,
      },
    ])
    expect(combined.value).toBe('300')
    expect(combined.displayValue).toBe('30')
    expect(combined.isLoading).toBe(false)
    expect(combined.error).toBeNull()
  })

  it('returns no value while any estimate is loading', () => {
    const combined = combineSequentialGasFeeResults([
      {
        value: '100',
        params: { gasLimit: '1', gasPrice: '1' },
        isLoading: false,
        error: null,
      },
      { isLoading: true, error: null },
    ])
    expect(combined.value).toBeUndefined()
    expect(combined.isLoading).toBe(true)
  })
})
