import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from 'test-utils/renderHookUnit'
import { Provider as JotaiProvider } from 'jotai'
import type { ReactNode } from 'react'
import { useSignInWithPasskey } from 'hooks/useSignInWithPasskey'
import { AppNotificationType } from 'uniswap/src/features/notifications/types'
import { pushNotification } from 'uniswap/src/features/notifications/slice'
import * as embeddedWallet from 'uniswap/src/features/passkey/embeddedWallet'
import { UnitagErrorCodes } from 'uniswap/src/features/unitags/types'
import { getLogger } from 'utilities/src/logger/logger'
import { mocked } from 'test-utils/mocked'
import { useDispatch } from 'react-redux'

jest.mock('utils/isIFramed', () => ({ isIFramed: () => false }))

jest.mock('react-redux', () => ({
  ...jest.requireActual<typeof import('react-redux')>('react-redux'),
  useDispatch: jest.fn(),
}))

const mockClaimUnitagImpl = jest.fn()
jest.mock('uniswap/src/features/unitags/hooks/useClaimUnitag', () => ({
  useClaimUnitag: () => mockClaimUnitagImpl,
}))

jest.mock('hooks/useConnect', () => ({
  useConnect: () => ({ connectWallet: jest.fn().mockResolvedValue(undefined) }),
}))

jest.mock('components/WalletModal/useOrderedConnections', () => ({
  useConnectorWithId: () => ({ name: 'Embedded', type: 'injected' }),
}))

jest.mock('state/embeddedWallet/store', () => ({
  useEmbeddedWalletState: () => ({
    setWalletAddress: jest.fn(),
    setIsConnected: jest.fn(),
  }),
}))

jest.mock('hooks/useModalState', () => ({
  useModalState: () => ({ openModal: jest.fn(), closeModal: jest.fn() }),
}))

jest.mock('uniswap/src/features/telemetry/send', () => ({
  sendAnalyticsEvent: jest.fn(),
}))

jest.mock('uniswap/src/features/passkey/embeddedWallet', () => ({
  createNewEmbeddedWallet: jest.fn(),
  signInWithPasskey: jest.fn(),
  signMessagesWithPasskey: jest.fn(),
}))

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  return function Wrapper({ children }: { children?: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <JotaiProvider>{children}</JotaiProvider>
      </QueryClientProvider>
    )
  }
}

describe('useSignInWithPasskey (unitag claim)', () => {
  const dispatchMock = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    mocked(useDispatch).mockReturnValue(dispatchMock as ReturnType<typeof useDispatch>)
    mockClaimUnitagImpl.mockReset()
    mocked(embeddedWallet.createNewEmbeddedWallet).mockResolvedValue(
      '0x0000000000000000000000000000000000000001',
    )
    mocked(embeddedWallet.signMessagesWithPasskey).mockResolvedValue(['0x' + '11'.repeat(32)])
  })

  it('should retry only retryable failures and call signMessagesWithPasskey once per claim attempt', async () => {
    let claimCalls = 0
    mockClaimUnitagImpl.mockImplementation(async (_claim, _ctx, _addr, signMessage) => {
      claimCalls += 1
      if (signMessage) {
        await signMessage('sign-me')
      }
      if (claimCalls < 3) {
        return { claimError: 'transient', retryable: true }
      }
      return { claimError: undefined, retryable: false }
    })

    const errorSpy = jest.spyOn(getLogger(), 'error').mockImplementation()

    const { result } = renderHook(
      () =>
        useSignInWithPasskey({
          createNewWallet: true,
          unitag: 'myunitag',
        }),
      { wrapper: createWrapper() },
    )

    await act(async () => {
      await result.current.mutateAsync()
    })

    expect(mockClaimUnitagImpl).toHaveBeenCalledTimes(3)
    expect(embeddedWallet.signMessagesWithPasskey).toHaveBeenCalledTimes(3)
    expect(dispatchMock).not.toHaveBeenCalled()
    expect(errorSpy).not.toHaveBeenCalled()
    errorSpy.mockRestore()
  })

  it('should not retry non-retryable claim errors; dispatch error notification and log once', async () => {
    mockClaimUnitagImpl.mockImplementation(async (_c, _ctx, _addr, signMessage) => {
      if (signMessage) {
        await signMessage('x')
      }
      return {
        claimError: 'Username taken',
        errorCode: UnitagErrorCodes.UnitagNotAvailable,
        retryable: false,
      }
    })

    const errorSpy = jest.spyOn(getLogger(), 'error').mockImplementation()

    const { result } = renderHook(
      () =>
        useSignInWithPasskey({
          createNewWallet: true,
          unitag: 'taken',
        }),
      { wrapper: createWrapper() },
    )

    await act(async () => {
      await result.current.mutateAsync()
    })

    expect(mockClaimUnitagImpl).toHaveBeenCalledTimes(1)
    expect(embeddedWallet.signMessagesWithPasskey).toHaveBeenCalledTimes(1)
    expect(dispatchMock).toHaveBeenCalledWith(
      pushNotification({
        type: AppNotificationType.Error,
        errorMessage: 'Username taken',
        errorCode: UnitagErrorCodes.UnitagNotAvailable,
      }),
    )
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(errorSpy.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({
        extra: expect.objectContaining({
          errorCode: UnitagErrorCodes.UnitagNotAvailable,
          retryable: false,
        }),
      }),
    )
    errorSpy.mockRestore()
  })

  it('should dispatch and log once when all retryable attempts are exhausted', async () => {
    mockClaimUnitagImpl.mockImplementation(async (_c, _ctx, _addr, signMessage) => {
      if (signMessage) {
        await signMessage('x')
      }
      return { claimError: 'still failing', retryable: true }
    })

    const errorSpy = jest.spyOn(getLogger(), 'error').mockImplementation()

    const { result } = renderHook(
      () =>
        useSignInWithPasskey({
          createNewWallet: true,
          unitag: 'u',
        }),
      { wrapper: createWrapper() },
    )

    await act(async () => {
      await result.current.mutateAsync()
    })

    expect(mockClaimUnitagImpl).toHaveBeenCalledTimes(3)
    expect(embeddedWallet.signMessagesWithPasskey).toHaveBeenCalledTimes(3)
    expect(dispatchMock).toHaveBeenCalledWith(
      pushNotification({
        type: AppNotificationType.Error,
        errorMessage: 'still failing',
      }),
    )
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(errorSpy.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({
        extra: expect.objectContaining({
          retryable: true,
        }),
      }),
    )
    errorSpy.mockRestore()
  })
})
