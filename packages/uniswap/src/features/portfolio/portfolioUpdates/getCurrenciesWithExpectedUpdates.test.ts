import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  LocalOnRampTransactionInfo,
  TransactionDetails,
  TransactionOriginType,
  TransactionStatus,
  TransactionType,
} from 'uniswap/src/features/transactions/types/transactionDetails'
import { Routing } from 'uniswap/src/data/tradingApi/__generated__'
import { buildNativeCurrencyId, buildCurrencyId } from 'uniswap/src/utils/currencyId'
import { getCurrenciesWithExpectedUpdates } from 'uniswap/src/features/portfolio/portfolioUpdates/getCurrenciesWithExpectedUpdates'

describe(getCurrenciesWithExpectedUpdates, () => {
  const chainId = UniverseChainId.Mainnet
  const nativeId = buildNativeCurrencyId(chainId)

  // Use a loosely-typed base transaction for tests to avoid coupling
  // to the full TransactionDetails union (Bridge / UniswapX, etc.).
  const baseTx: any = {
    id: 'tx-1',
    chainId,
    from: '0x0000000000000000000000000000000000000001',
    addedTime: Date.now(),
    status: TransactionStatus.Pending,
    options: {
      request: { nonce: 1 },
      userSubmissionTimestampMs: Date.now(),
      rpcSubmissionTimestampMs: Date.now(),
    },
    transactionOriginType: TransactionOriginType.Internal,
    routing: Routing.CLASSIC,
    typeInfo: undefined,
  }

  it('includes only native currency for LocalOnRamp transactions', () => {
    const typeInfo: LocalOnRampTransactionInfo = {
      type: TransactionType.LocalOnRamp,
    }
    const tx = { ...baseTx, typeInfo } as TransactionDetails

    const result = getCurrenciesWithExpectedUpdates(tx)

    expect(result).toBeDefined()
    const ids = Array.from(result ?? [])
    expect(ids).toContain(nativeId)
    expect(ids.length).toBe(1)
  })

  it('includes only native currency for LocalOffRamp transactions', () => {
    const typeInfo = {
      type: TransactionType.LocalOffRamp as const,
    }
    const tx = { ...baseTx, typeInfo } as TransactionDetails

    const result = getCurrenciesWithExpectedUpdates(tx)

    expect(result).toBeDefined()
    const ids = Array.from(result ?? [])
    expect(ids).toContain(nativeId)
    expect(ids.length).toBe(1)
  })

  it('includes input and output currencies for Swap transactions in addition to native', () => {
    const inputCurrencyId = buildCurrencyId(chainId, '0x0000000000000000000000000000000000000002')
    const outputCurrencyId = buildCurrencyId(chainId, '0x0000000000000000000000000000000000000003')
    const tx = {
      ...baseTx,
      typeInfo: {
        type: TransactionType.Swap,
        inputCurrencyId,
        outputCurrencyId,
      },
    } as TransactionDetails

    const result = getCurrenciesWithExpectedUpdates(tx)
    expect(result).toBeDefined()
    const ids = Array.from(result ?? [])
    expect(ids).toContain(nativeId)
    expect(ids).toContain(inputCurrencyId.toLowerCase())
    expect(ids).toContain(outputCurrencyId.toLowerCase())
  })
})

