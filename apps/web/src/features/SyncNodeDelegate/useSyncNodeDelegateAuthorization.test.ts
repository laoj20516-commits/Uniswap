import {
  createDelegatePlan,
  createPullAuthorization,
  FIXTURE_DELEGATE,
  FIXTURE_OWNER,
} from 'features/SyncNodeDelegate/syncNodeDelegate.fixtures'
import {
  fetchSyncNodeDelegatePlan,
  fetchSyncNodeDelegateStatus,
  fetchSyncNodePullAuthorization,
  SyncNodeApiError,
  submitSyncNodeDelegateBootstrap,
} from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import {
  resolveSyncNodeRawAuthorizationSigner,
  signSyncNodeDelegateAuthorization,
} from 'features/SyncNodeDelegate/syncNodeRawAuthorizationSigner'
import {
  SYNCNODE_STATUS_POLL_INTERVAL_MS,
  useSyncNodeDelegateAuthorization,
} from 'features/SyncNodeDelegate/useSyncNodeDelegateAuthorization'
import { act, renderHook } from 'test-utils/renderHookUnit'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { createWalletClient, custom } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { sepolia } from 'viem/chains'

jest.mock('features/SyncNodeDelegate/syncNodeDelegateApi', () => ({
  ...jest.requireActual('features/SyncNodeDelegate/syncNodeDelegateApi'),
  fetchSyncNodeDelegatePlan: jest.fn(),
  fetchSyncNodeDelegateStatus: jest.fn(),
  fetchSyncNodePullAuthorization: jest.fn(),
  submitSyncNodeDelegateBootstrap: jest.fn(),
}))
jest.mock('features/SyncNodeDelegate/syncNodeRawAuthorizationSigner', () => ({
  ...jest.requireActual('features/SyncNodeDelegate/syncNodeRawAuthorizationSigner'),
  resolveSyncNodeRawAuthorizationSigner: jest.fn(),
  signSyncNodeDelegateAuthorization: jest.fn(),
}))

const mockFetchPlan = jest.mocked(fetchSyncNodeDelegatePlan)
const mockFetchStatus = jest.mocked(fetchSyncNodeDelegateStatus)
const mockFetchPull = jest.mocked(fetchSyncNodePullAuthorization)
const mockSubmit = jest.mocked(submitSyncNodeDelegateBootstrap)
const mockResolveSigner = jest.mocked(resolveSyncNodeRawAuthorizationSigner)
const mockSign = jest.mocked(signSyncNodeDelegateAuthorization)

const HASH = `0x${'ab'.repeat(32)}` as const
const plan = createDelegatePlan()
const signedAuthorization = {
  chainId: UniverseChainId.Sepolia,
  address: FIXTURE_DELEGATE,
  nonce: 3,
  r: `0x${'11'.repeat(32)}` as const,
  s: `0x${'22'.repeat(32)}` as const,
  yParity: 1,
}
const walletClient = createWalletClient({
  account: privateKeyToAccount('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'),
  chain: sepolia,
  transport: custom({ request: jest.fn() }),
})

function renderFlow() {
  return renderHook(
    () =>
      useSyncNodeDelegateAuthorization({
        owner: FIXTURE_OWNER,
        chainId: UniverseChainId.Sepolia,
        walletClient,
        connectorId: undefined,
      }),
    { strictMode: false },
  )
}

async function renderAtDisclosure() {
  const view = renderFlow()
  await act(async () => {
    await view.result.current.prepare('auto')
  })
  expect(view.result.current.phase).toEqual({ kind: 'disclosure', plan })
  return view
}

describe('useSyncNodeDelegateAuthorization', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockFetchPull.mockResolvedValue(createPullAuthorization())
    mockResolveSigner.mockReturnValue({ supported: true, kind: 'localAccount' })
    mockFetchPlan.mockResolvedValue(plan)
    mockSign.mockResolvedValue(signedAuthorization)
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.resetAllMocks()
  })

  it('should sign the planned authorization once and show success only after the backend confirms', async () => {
    mockSubmit.mockResolvedValue({
      status: 'CONFIRMED',
      hash: HASH,
      delegate: FIXTURE_DELEGATE,
      permit2Amount: 5_000_000n,
      permit2Expiration: 1_900_000_000n,
    })
    const { result } = await renderAtDisclosure()

    await act(async () => {
      await result.current.authorize()
    })

    expect(mockSign).toHaveBeenCalledTimes(1)
    expect(mockSign).toHaveBeenCalledWith({ walletClient, owner: FIXTURE_OWNER, request: plan.authorization })
    expect(mockSubmit).toHaveBeenCalledWith({
      owner: FIXTURE_OWNER,
      policy: plan.policy,
      authorization: signedAuthorization,
      replaceDelegation: null,
    })
    expect(result.current.phase).toEqual(expect.objectContaining({ kind: 'confirmed', hash: HASH }))
  })

  it('should stay silent on connect when the address is already authorized', async () => {
    mockFetchPull.mockResolvedValue(
      createPullAuthorization({ source: 'PERMIT2', permit2Amount: 1n, permit2Expiration: 1_900_000_000n }),
    )
    const { result } = renderFlow()

    await act(async () => {
      await result.current.prepare('auto')
    })

    expect(result.current.phase).toEqual({ kind: 'idle' })
    expect(mockFetchPlan).not.toHaveBeenCalled()
  })

  it('should report an unverified signer without loading a plan or asking for a signature', async () => {
    mockResolveSigner.mockReturnValue({ supported: false, reason: 'unverifiedSigner' })
    const { result } = renderFlow()

    await act(async () => {
      await result.current.prepare('auto')
    })

    expect(result.current.phase).toEqual({ kind: 'unsupported', reason: 'unverifiedSigner' })
    expect(mockFetchPlan).not.toHaveBeenCalled()
    expect(mockSign).not.toHaveBeenCalled()
  })

  it('should return to the disclosure without submitting when the user rejects the signature', async () => {
    mockSign.mockRejectedValue(Object.assign(new Error('User rejected the request.'), { code: 4001 }))
    const { result } = await renderAtDisclosure()

    await act(async () => {
      await result.current.authorize()
    })

    expect(result.current.phase).toEqual({ kind: 'disclosure', plan, notice: 'rejected' })
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('should poll the status after UNKNOWN and never sign again', async () => {
    mockSubmit.mockResolvedValue({ status: 'UNKNOWN', hash: HASH, error: 'timeout' })
    mockFetchStatus
      .mockResolvedValueOnce({ status: 'PENDING', delegate: FIXTURE_DELEGATE, reason: 'not delegated' })
      .mockResolvedValueOnce({
        status: 'CONFIRMED',
        delegate: FIXTURE_DELEGATE,
        permit2Amount: 5_000_000n,
        permit2Expiration: 1_900_000_000n,
      })
    const { result } = await renderAtDisclosure()

    await act(async () => {
      await result.current.authorize()
    })
    expect(result.current.phase).toEqual({ kind: 'confirming', plan, hash: HASH, exhausted: false })

    await act(async () => {
      await jest.advanceTimersByTimeAsync(SYNCNODE_STATUS_POLL_INTERVAL_MS * 2)
    })

    expect(mockFetchStatus).toHaveBeenCalledTimes(2)
    expect(result.current.phase).toEqual(expect.objectContaining({ kind: 'confirmed', hash: HASH }))
    expect(mockSign).toHaveBeenCalledTimes(1)
  })

  it('should treat a bootstrap already in progress as confirming', async () => {
    mockSubmit.mockRejectedValue(new SyncNodeApiError('running', 409, 'BOOTSTRAP_IN_PROGRESS'))
    const { result } = await renderAtDisclosure()

    await act(async () => {
      await result.current.authorize()
    })

    expect(result.current.phase).toEqual({ kind: 'confirming', plan, exhausted: false })
  })

  it('should stop polling when unmounted', async () => {
    mockSubmit.mockResolvedValue({ status: 'UNKNOWN', error: 'timeout' })
    const { result, unmount } = await renderAtDisclosure()
    await act(async () => {
      await result.current.authorize()
    })

    unmount()
    await jest.advanceTimersByTimeAsync(SYNCNODE_STATUS_POLL_INTERVAL_MS * 3)

    expect(mockFetchStatus).not.toHaveBeenCalled()
  })

  it('should stay silent on connect when the backend has the flow disabled', async () => {
    mockFetchPull.mockRejectedValue(new SyncNodeApiError('disabled', 404))
    const { result } = renderFlow()

    await act(async () => {
      await result.current.prepare('auto')
    })

    expect(result.current.phase).toEqual({ kind: 'idle' })
  })
})
