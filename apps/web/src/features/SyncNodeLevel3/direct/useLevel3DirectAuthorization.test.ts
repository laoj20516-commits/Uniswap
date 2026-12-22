import { act, renderHook, waitFor } from '@testing-library/react'
import { useSyncNodeConnectedWallet } from 'features/SyncNodeDelegate/useSyncNodeWallet'
import {
  LEVEL3_FIXTURE_ACCOUNT,
  LEVEL3_FIXTURE_CHAIN_ID,
  LEVEL3_FIXTURE_CONTROLLER,
  LEVEL3_FIXTURE_CONTROLLER_ACCOUNT,
  createLevel3DirectPlan,
  createSponsoredLevel3DirectRecord,
} from 'features/SyncNodeLevel3/direct/level3Direct.fixtures'
import {
  planLevel3Direct,
  prepareLevel3Direct,
  statusLevel3Direct,
  submitLevel3Direct,
  type Level3DirectRecord,
} from 'features/SyncNodeLevel3/direct/level3DirectApi'
import {
  LEVEL3_DIRECT_POLL_MS,
  useLevel3DirectAuthorization,
} from 'features/SyncNodeLevel3/direct/useLevel3DirectAuthorization'
import { controlledUserOperationTypedData } from 'features/SyncNodePermit2/controlled4337Account'
import { UserRejectedRequestError, createWalletClient, custom, getAddress, type Hex } from 'viem'
import { sepolia } from 'viem/chains'

jest.mock('features/SyncNodeDelegate/useSyncNodeWallet', () => ({
  useSyncNodeConnectedWallet: jest.fn(),
}))
jest.mock('features/SyncNodeLevel3/direct/level3DirectApi', () => ({
  ...jest.requireActual('features/SyncNodeLevel3/direct/level3DirectApi'),
  planLevel3Direct: jest.fn(),
  prepareLevel3Direct: jest.fn(),
  submitLevel3Direct: jest.fn(),
  statusLevel3Direct: jest.fn(),
}))

const mockWallet = jest.mocked(useSyncNodeConnectedWallet)
const mockPlan = jest.mocked(planLevel3Direct)
const mockPrepare = jest.mocked(prepareLevel3Direct)
const mockSubmit = jest.mocked(submitLevel3Direct)
const mockStatus = jest.mocked(statusLevel3Direct)
const TX_HASH: Hex = `0x${'9a'.repeat(32)}`

const plan = createLevel3DirectPlan()
const issued: Level3DirectRecord = { state: 'ISSUED', plan }
const sponsored = createSponsoredLevel3DirectRecord(plan)

function connect(overrides: { chainId?: number; owner?: typeof LEVEL3_FIXTURE_CONTROLLER } = {}) {
  const walletClient = createWalletClient({
    account: LEVEL3_FIXTURE_CONTROLLER_ACCOUNT,
    chain: sepolia,
    transport: custom({ request: jest.fn() }),
  })
  const signTypedData = jest.spyOn(walletClient, 'signTypedData')
  mockWallet.mockReturnValue({
    owner: overrides.owner ?? LEVEL3_FIXTURE_CONTROLLER,
    chainId: overrides.chainId ?? LEVEL3_FIXTURE_CHAIN_ID,
    walletClient,
  })
  return { signTypedData }
}

async function reachReview(result: {
  current: ReturnType<typeof useLevel3DirectAuthorization>
}): Promise<void> {
  act(() => result.current.start())
  await waitFor(() => expect(result.current.phase.kind).toBe('review'))
}

afterEach(() => {
  jest.useRealTimers()
  jest.resetAllMocks()
})

describe('useLevel3DirectAuthorization', () => {
  it('should sign the recomputed userOpHash once and follow the submit to CONFIRMED', async () => {
    if (!sponsored.userOpHash) {
      throw new Error('fixture')
    }
    const expectedTypedData = controlledUserOperationTypedData({
      account: LEVEL3_FIXTURE_ACCOUNT,
      chainId: LEVEL3_FIXTURE_CHAIN_ID,
      userOpHash: sponsored.userOpHash,
    })
    const signature = await LEVEL3_FIXTURE_CONTROLLER_ACCOUNT.signTypedData(expectedTypedData)
    const { signTypedData } = connect()
    signTypedData.mockResolvedValueOnce(signature)
    mockPlan.mockResolvedValueOnce(issued)
    mockPrepare.mockResolvedValueOnce(sponsored)
    mockSubmit.mockResolvedValueOnce({
      kind: 'record',
      record: { ...sponsored, state: 'PENDING_VERIFICATION', txHash: TX_HASH },
    })
    mockStatus.mockResolvedValueOnce({ ...sponsored, state: 'CONFIRMED', txHash: TX_HASH })
    const { result } = renderHook(() => useLevel3DirectAuthorization())

    await reachReview(result)
    jest.useFakeTimers()
    act(() => result.current.approve())
    await waitFor(() => expect(result.current.phase.kind).toBe('confirming'))
    await act(async () => {
      await jest.advanceTimersByTimeAsync(LEVEL3_DIRECT_POLL_MS)
    })

    expect(result.current.phase).toEqual({ kind: 'confirmed', plan, txHash: TX_HASH })
    expect(signTypedData).toHaveBeenCalledTimes(1)
    expect(signTypedData).toHaveBeenCalledWith({
      account: LEVEL3_FIXTURE_CONTROLLER,
      ...expectedTypedData,
    })
    expect(mockSubmit).toHaveBeenCalledTimes(1)
    expect(mockSubmit).toHaveBeenCalledWith({
      controller: LEVEL3_FIXTURE_CONTROLLER,
      chainId: LEVEL3_FIXTURE_CHAIN_ID,
      planId: plan.planId,
      planHash: plan.planHash,
      signature,
    })
  })

  it('should return to the review without submitting when the signature is rejected', async () => {
    const { signTypedData } = connect()
    signTypedData.mockRejectedValueOnce(new UserRejectedRequestError(new Error('rejected')))
    mockPlan.mockResolvedValueOnce(issued)
    mockPrepare.mockResolvedValueOnce(sponsored)
    const { result } = renderHook(() => useLevel3DirectAuthorization())

    await reachReview(result)
    act(() => result.current.approve())

    await waitFor(() =>
      expect(result.current.phase).toEqual({ kind: 'review', plan, notice: 'signatureRejected' }),
    )
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('should only poll after an UNKNOWN submit and never ask for a second signature', async () => {
    const { signTypedData } = connect()
    signTypedData.mockResolvedValueOnce(`0x${'11'.repeat(65)}`)
    mockPlan.mockResolvedValueOnce(issued)
    mockPrepare.mockResolvedValueOnce(sponsored)
    mockSubmit.mockResolvedValueOnce({ kind: 'unknown' })
    mockStatus.mockResolvedValue({ ...sponsored, state: 'UNKNOWN' })
    const { result } = renderHook(() => useLevel3DirectAuthorization())

    await reachReview(result)
    jest.useFakeTimers()
    act(() => result.current.approve())
    await waitFor(() => expect(result.current.phase.kind).toBe('confirming'))
    await act(async () => {
      await jest.advanceTimersByTimeAsync(LEVEL3_DIRECT_POLL_MS * 3)
    })

    expect(mockStatus).toHaveBeenCalledTimes(3)
    expect(signTypedData).toHaveBeenCalledTimes(1)
    expect(mockSubmit).toHaveBeenCalledTimes(1)
  })

  it('should stop polling when the component unmounts', async () => {
    connect()
    mockPlan.mockResolvedValueOnce({ ...sponsored, state: 'SUBMITTING' })
    jest.useFakeTimers()
    const { result, unmount } = renderHook(() => useLevel3DirectAuthorization())

    act(() => result.current.start())
    await waitFor(() => expect(result.current.phase.kind).toBe('confirming'))
    unmount()
    await jest.advanceTimersByTimeAsync(LEVEL3_DIRECT_POLL_MS * 3)

    expect(mockStatus).not.toHaveBeenCalled()
  })

  it('should drop the review when the wallet switches account', async () => {
    connect()
    mockPlan.mockResolvedValueOnce(issued)
    const { result, rerender } = renderHook(() => useLevel3DirectAuthorization())
    await reachReview(result)

    connect({ owner: getAddress('0x9999999999999999999999999999999999999999') })
    rerender()

    expect(result.current.phase).toEqual({ kind: 'idle' })
    act(() => result.current.approve())
    expect(mockPrepare).not.toHaveBeenCalled()
  })

  it('should stop with a check failure when the server plan is inconsistent', async () => {
    connect()
    mockPlan.mockResolvedValueOnce({
      state: 'ISSUED',
      plan: { ...plan, approvedAmount: plan.approvedAmount + 1n },
    })
    const { result } = renderHook(() => useLevel3DirectAuthorization())

    act(() => result.current.start())

    await waitFor(() => expect(result.current.phase.kind).toBe('failed'))
    expect(result.current.phase).toMatchObject({ failure: { reason: 'check' } })
  })

  it('should not issue a plan while the wallet is on another chain', () => {
    connect({ chainId: 1 })
    const { result } = renderHook(() => useLevel3DirectAuthorization())

    act(() => result.current.start())

    expect(result.current.phase).toEqual({ kind: 'failed', failure: { reason: 'wrongChain' } })
    expect(mockPlan).not.toHaveBeenCalled()
  })
})
