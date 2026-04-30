import { BigNumber } from '@ethersproject/bignumber'
import { permit2Address } from '@uniswap/permit2-sdk'
import { useAccount } from 'hooks/useAccount'
import store from 'state'
import {
  useHasPendingApproval,
  useHasPendingRevocation,
  useTransactionAdder,
  useTransactionCanceller,
  useTransactionRemover,
} from 'state/transactions/hooks'
import { clearAllTransactions, finalizeTransaction } from 'state/transactions/reducer'
import { TransactionInfo, WebTransactionType } from 'state/transactions/types'
import { TransactionType as UniswapTransactionType } from 'uniswap/src/features/transactions/types/transactionDetails'
import {
  createMockAppAccountChainOnly,
  createMockAppAccountConnected,
} from 'test-utils/appAccountTestDoubles'
import { mocked } from 'test-utils/mocked'
import { act, type TestRenderHookOptions } from 'test-utils/render'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

const PERMIT2_ADDRESS_MAINNET = permit2Address(UniverseChainId.Mainnet)

const pendingTransactionResponse = {
  hash: '0x123',
  timestamp: 1000,
  from: '0x123',
  wait: jest.fn(),
  nonce: 1,
  gasLimit: BigNumber.from(1000),
  data: '0x',
  value: BigNumber.from(0),
  chainId: UniverseChainId.Mainnet,
  confirmations: 0,
  blockNumber: undefined,
  blockHash: undefined,
}

const mockApprovalTransactionInfo: TransactionInfo = {
  type: UniswapTransactionType.WebOnly,
  webType: WebTransactionType.APPROVAL,
  tokenAddress: USDC_MAINNET.address,
  spender: PERMIT2_ADDRESS_MAINNET,
  amount: '10000',
}

const mockRevocationTransactionInfo: TransactionInfo = {
  ...mockApprovalTransactionInfo,
  amount: '0',
}

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

/**
 * `flushProviderAsyncState` 使用真实 `setTimeout`；本文件 `beforeEach` 启用了 fake timers，
 * 若不暂时切回 real timers，`renderHookAndFlush` 会永远等不到 timer 回调 → 15s 超时。
 */
async function renderHookAndFlushWithRealTimers<Result, Props>(
  hook: (initialProps: Props) => Result,
  options?: TestRenderHookOptions<Props>,
) {
  jest.useRealTimers()
  try {
    return await renderHookAndFlush(hook, options)
  } finally {
    jest.useFakeTimers()
  }
}

describe('Transactions hooks', () => {
  beforeEach(() => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: '0x123',
        chainId: UniverseChainId.Mainnet,
      }),
    )

    jest.useFakeTimers()
    store.dispatch(
      clearAllTransactions({ account: '0x123', chainId: UniverseChainId.Mainnet }),
    )
  })

  async function addPendingTransaction(txInfo: TransactionInfo) {
    const { result } = await renderHookAndFlushWithRealTimers(() => useTransactionAdder())
    act(() => {
      result.current(pendingTransactionResponse, txInfo)
    })
  }

  async function addConfirmedTransaction(txInfo: TransactionInfo) {
    await addPendingTransaction(txInfo)

    act(() => {
      store.dispatch(
        finalizeTransaction({
          account: pendingTransactionResponse.from,
          chainId: UniverseChainId.Mainnet,
          hash: pendingTransactionResponse.hash,
          status: TransactionStatus.Confirmed,
        }),
      )
    })
  }

  it('useTransactionAdder adds a transaction', async () => {
    await addPendingTransaction(mockApprovalTransactionInfo)
    expect(
      store.getState().localWebTransactions['0x123']?.[UniverseChainId.Mainnet]?.[
        pendingTransactionResponse.hash
      ],
    ).toEqual({
      hash: pendingTransactionResponse.hash,
      info: mockApprovalTransactionInfo,
      from: pendingTransactionResponse.from,
      addedTime: Date.now(),
      nonce: pendingTransactionResponse.nonce,
      deadline: undefined,
      status: TransactionStatus.Pending,
    })
  })

  it('useTransactionRemover removes a transaction', async () => {
    await addPendingTransaction(mockApprovalTransactionInfo)

    const { result: remover } = await renderHookAndFlushWithRealTimers(() => useTransactionRemover())
    act(() => {
      remover.current(pendingTransactionResponse.hash)
    })
    expect(
      store.getState().localWebTransactions['0x123']?.[UniverseChainId.Mainnet]?.[
        pendingTransactionResponse.hash
      ],
    ).toBeUndefined()
  })

  describe('useHasPendingApproval', () => {
    it('returns true when there is a pending transaction', async () => {
      await addPendingTransaction(mockApprovalTransactionInfo)
      const { result } = await renderHookAndFlushWithRealTimers(() =>
        useHasPendingApproval(USDC_MAINNET, PERMIT2_ADDRESS_MAINNET),
      )
      expect(result.current).toBe(true)
    })

    it('returns false when there is a pending transaction but it is not an approval', async () => {
      await addPendingTransaction({
        type: UniswapTransactionType.WebOnly,
        webType: WebTransactionType.SUBMIT_PROPOSAL,
      })
      const { result } = await renderHookAndFlushWithRealTimers(() =>
        useHasPendingApproval(USDC_MAINNET, PERMIT2_ADDRESS_MAINNET),
      )
      expect(result.current).toBe(false)
    })

    it('returns false when there is a pending approval but it is not for the current chain', async () => {
      mocked(useAccount).mockReturnValue(createMockAppAccountChainOnly(UniverseChainId.Base))
      await addPendingTransaction(mockApprovalTransactionInfo)
      const { result } = await renderHookAndFlushWithRealTimers(() =>
        useHasPendingApproval(USDC_MAINNET, PERMIT2_ADDRESS_MAINNET),
      )
      expect(result.current).toBe(false)
    })

    it('returns false when there is a confirmed approval transaction', async () => {
      await addConfirmedTransaction(mockApprovalTransactionInfo)
      const { result } = await renderHookAndFlushWithRealTimers(() =>
        useHasPendingApproval(USDC_MAINNET, PERMIT2_ADDRESS_MAINNET),
      )
      expect(result.current).toBe(false)
    })

    it('returns false when there are no pending transactions', async () => {
      const { result } = await renderHookAndFlushWithRealTimers(() =>
        useHasPendingApproval(USDC_MAINNET, PERMIT2_ADDRESS_MAINNET),
      )
      expect(result.current).toBe(false)
    })

    it('returns false when there is a pending revocation', async () => {
      await addPendingTransaction(mockRevocationTransactionInfo)
      const { result } = await renderHookAndFlushWithRealTimers(() =>
        useHasPendingApproval(USDC_MAINNET, PERMIT2_ADDRESS_MAINNET),
      )
      expect(result.current).toBe(false)
    })
  })

  describe('useHasPendingRevocation', () => {
    it('returns true when there is a pending revocation', async () => {
      await addPendingTransaction(mockRevocationTransactionInfo)
      const { result } = await renderHookAndFlushWithRealTimers(() =>
        useHasPendingRevocation(USDC_MAINNET, PERMIT2_ADDRESS_MAINNET),
      )
      expect(result.current).toBe(true)
    })

    it('returns false when there is a pending transaction but it is not a revocation', async () => {
      await addPendingTransaction({
        type: UniswapTransactionType.WebOnly,
        webType: WebTransactionType.SUBMIT_PROPOSAL,
      })
      const { result } = await renderHookAndFlushWithRealTimers(() =>
        useHasPendingRevocation(USDC_MAINNET, PERMIT2_ADDRESS_MAINNET),
      )
      expect(result.current).toBe(false)
    })

    it('returns false when there is a pending revocation but it is not for the current chain', async () => {
      mocked(useAccount).mockReturnValue(createMockAppAccountChainOnly(UniverseChainId.Base))
      await addPendingTransaction(mockRevocationTransactionInfo)
      const { result } = await renderHookAndFlushWithRealTimers(() =>
        useHasPendingRevocation(USDC_MAINNET, PERMIT2_ADDRESS_MAINNET),
      )
      expect(result.current).toBe(false)
    })

    it('returns false when there is a confirmed approval transaction', async () => {
      await addConfirmedTransaction(mockRevocationTransactionInfo)
      const { result } = await renderHookAndFlushWithRealTimers(() =>
        useHasPendingRevocation(USDC_MAINNET, PERMIT2_ADDRESS_MAINNET),
      )
      expect(result.current).toBe(false)
    })

    it('returns false when there are no pending transactions', async () => {
      const { result } = await renderHookAndFlushWithRealTimers(() =>
        useHasPendingRevocation(USDC_MAINNET, PERMIT2_ADDRESS_MAINNET),
      )
      expect(result.current).toBe(false)
    })

    it('returns false when there is a pending approval', async () => {
      await addPendingTransaction(mockApprovalTransactionInfo)
      const { result } = await renderHookAndFlushWithRealTimers(() =>
        useHasPendingRevocation(USDC_MAINNET, PERMIT2_ADDRESS_MAINNET),
      )
      expect(result.current).toBe(false)
    })
  })

  describe('useTransactionCanceller', () => {
    it('Replaces the original tx with a cancel tx with a different hash', async () => {
      await addPendingTransaction(mockApprovalTransactionInfo)
      const { result: canceller } = await renderHookAndFlushWithRealTimers(() => useTransactionCanceller())

      const originalTransactionDetails =
        store.getState().localWebTransactions['0x123']?.[UniverseChainId.Mainnet]?.[
          pendingTransactionResponse.hash
        ]

      act(() =>
        canceller.current(pendingTransactionResponse.hash, UniverseChainId.Mainnet, '0x456'),
      )

      expect(
        store.getState().localWebTransactions['0x123']?.[UniverseChainId.Mainnet]?.[
          pendingTransactionResponse.hash
        ],
      ).toBeUndefined()

      expect(
        store.getState().localWebTransactions['0x123']?.[UniverseChainId.Mainnet]?.['0x456'],
      ).toEqual({
        ...originalTransactionDetails,
        hash: '0x456',
        cancelled: true,
      })
    })
  })
})
