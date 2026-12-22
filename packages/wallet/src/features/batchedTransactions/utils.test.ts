import { TransactionRequest } from 'uniswap/src/data/tradingApi/__generated__/models/TransactionRequest'
import { EthTransaction } from 'uniswap/src/types/walletConnect'
import type { Address } from 'viem'
import {
  generateBatchId,
  shouldSendWalletCallsSequentially,
  transactionRequestsToEthTransactions,
  transformCallsToTransactionRequests,
} from 'wallet/src/features/batchedTransactions/utils'

describe(generateBatchId, () => {
  it('generates a batch ID with correct format', () => {
    const batchId = generateBatchId()

    // Should start with 0x
    expect(batchId.startsWith('0x')).toBe(true)

    // Should be 66 characters long (0x + 64 hex chars)
    expect(batchId.length).toBe(66)

    // Should only contain valid hex characters after 0x
    const hexPart = batchId.slice(2)
    expect(/^[0-9a-f]+$/.test(hexPart)).toBe(true)
  })

  it('generates different IDs on each call', () => {
    const id1 = generateBatchId()
    const id2 = generateBatchId()
    expect(id1).not.toBe(id2)
  })
})

describe(transformCallsToTransactionRequests, () => {
  const mockChainId = 1
  const mockAccountAddress: Address = '0x1111111111111111111111111111111111111111'
  const addrA = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
  const addrB = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'

  const validCall1: EthTransaction = {
    to: addrA,
    data: '0xabcd',
    value: '0x1',
    from: '0xcccccccccccccccccccccccccccccccccccccccc',
  }

  const validCall2: EthTransaction = {
    to: addrB,
    data: '0x1234',
    value: '0x2',
  }

  const invalidCallMissingTo: EthTransaction = {
    data: '0x00',
    value: '0x3',
  }

  /** Odd-length calldata after 0x */
  const invalidCallOddCalldata: EthTransaction = {
    to: addrA,
    data: '0xf',
    value: '0x4',
  }

  /** `value` must be 0x + ≥1 hex digit */
  const invalidCallBadValue: EthTransaction = {
    to: addrB,
    data: '0x00',
    value: '0x',
  }

  it('should transform valid calls correctly', () => {
    const calls = [validCall1, validCall2]
    const expected: TransactionRequest[] = [
      {
        to: validCall1.to!,
        data: validCall1.data!,
        value: validCall1.value!,
        from: mockAccountAddress,
        chainId: mockChainId,
      },
      {
        to: validCall2.to!,
        data: validCall2.data!,
        value: validCall2.value!,
        from: mockAccountAddress,
        chainId: mockChainId,
      },
    ]

    const result = transformCallsToTransactionRequests(calls, mockChainId, mockAccountAddress)
    expect(result).toEqual(expected)
  })

  it('should default omitted data to 0x and value to 0x0', () => {
    const calls: EthTransaction[] = [{ to: addrA }]
    expect(transformCallsToTransactionRequests(calls, mockChainId, mockAccountAddress)).toEqual([
      {
        to: addrA,
        data: '0x',
        value: '0x0',
        from: mockAccountAddress,
        chainId: mockChainId,
      },
    ])
  })

  it('should forward valid gasLimit and gasPrice', () => {
    const calls: EthTransaction[] = [
      {
        to: addrA,
        data: '0x',
        value: '0x0',
        gasLimit: '0x5208',
        gasPrice: '0x3b9aca00',
      },
    ]
    expect(transformCallsToTransactionRequests(calls, mockChainId, mockAccountAddress)).toEqual([
      {
        to: addrA,
        data: '0x',
        value: '0x0',
        from: mockAccountAddress,
        chainId: mockChainId,
        gasLimit: '0x5208',
        gasPrice: '0x3b9aca00',
      },
    ])
  })

  it('should omit gas fields when hex quantity is invalid', () => {
    const calls: EthTransaction[] = [
      {
        to: addrA,
        data: '0x',
        value: '0x0',
        gasLimit: '0x',
        gasPrice: 'not-hex',
      },
    ]
    const rows = transformCallsToTransactionRequests(calls, mockChainId, mockAccountAddress)
    expect(rows).toHaveLength(1)
    const row = rows[0]!
    expect(row).toEqual({
      to: addrA,
      data: '0x',
      value: '0x0',
      from: mockAccountAddress,
      chainId: mockChainId,
    })
    expect(row.gasLimit).toBeUndefined()
    expect(row.gasPrice).toBeUndefined()
  })

  it('should filter out calls with non-20-byte to address', () => {
    const calls: EthTransaction[] = [{ to: '0xdef', data: '0x00', value: '0x0' }]
    expect(transformCallsToTransactionRequests(calls, mockChainId, mockAccountAddress)).toEqual([])
  })

  it('should filter out calls with odd-length calldata (incomplete byte)', () => {
    const calls: EthTransaction[] = [{ to: addrA, data: '0xabc', value: '0x0' }]
    expect(transformCallsToTransactionRequests(calls, mockChainId, mockAccountAddress)).toEqual([])
  })

  it('should return an empty array when chainId is not a positive integer', () => {
    const calls: EthTransaction[] = [validCall1]
    expect(transformCallsToTransactionRequests(calls, 0, mockAccountAddress)).toEqual([])
    expect(transformCallsToTransactionRequests(calls, -1, mockAccountAddress)).toEqual([])
    expect(transformCallsToTransactionRequests(calls, 1.2, mockAccountAddress)).toEqual([])
  })

  it('should filter out invalid calls', () => {
    const calls = [
      validCall1,
      invalidCallMissingTo,
      validCall2,
      invalidCallOddCalldata,
      invalidCallBadValue,
    ]
    const expected: TransactionRequest[] = [
      {
        to: validCall1.to!,
        data: validCall1.data!,
        value: validCall1.value!,
        from: mockAccountAddress,
        chainId: mockChainId,
      },
      {
        to: validCall2.to!,
        data: validCall2.data!,
        value: validCall2.value!,
        from: mockAccountAddress,
        chainId: mockChainId,
      },
    ]

    const result = transformCallsToTransactionRequests(calls, mockChainId, mockAccountAddress)
    expect(result).toEqual(expected)
  })

  it('should return an empty array if all calls are invalid', () => {
    const calls = [invalidCallMissingTo, invalidCallOddCalldata, invalidCallBadValue]
    const result = transformCallsToTransactionRequests(calls, mockChainId, mockAccountAddress)
    expect(result).toEqual([])
  })

  it('should return an empty array if input calls array is empty', () => {
    const calls: EthTransaction[] = []
    const result = transformCallsToTransactionRequests(calls, mockChainId, mockAccountAddress)
    expect(result).toEqual([])
  })
})

describe(shouldSendWalletCallsSequentially.name, () => {
  it('is true only when atomic is not required and there are multiple calls', () => {
    expect(shouldSendWalletCallsSequentially(false, 2)).toBe(true)
    expect(shouldSendWalletCallsSequentially(false, 1)).toBe(false)
    expect(shouldSendWalletCallsSequentially(true, 2)).toBe(false)
    expect(shouldSendWalletCallsSequentially(undefined, 2)).toBe(false)
  })
})

describe(transactionRequestsToEthTransactions.name, () => {
  it('maps Trading API requests to EthTransaction shape', () => {
    const requests: TransactionRequest[] = [
      { to: '0x1', data: '0x', value: '0x0', from: '0x2', chainId: 1 },
    ]
    expect(transactionRequestsToEthTransactions(requests)).toEqual([
      { to: '0x1', data: '0x', value: '0x0', from: '0x2' },
    ])
  })
})
