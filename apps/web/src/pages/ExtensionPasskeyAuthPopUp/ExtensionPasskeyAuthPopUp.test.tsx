import { act, render, screen, waitFor } from '@testing-library/react'
import ExtensionPasskeyAuthPopUp from 'pages/ExtensionPasskeyAuthPopUp'
import { ExtensionToInterfaceRequestType } from 'uniswap/src/extension/messagePassing/types/requests'
import { ExtensionPasskeySignInDenialReason } from 'uniswap/src/features/passkey/extensionPasskeySignInDenialReason'
import { InterfaceEventNameLocal } from 'uniswap/src/features/telemetry/constants/interface'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { TRUSTED_CHROME_EXTENSION_IDS } from 'utilities/src/environment/extensionId'

let mockSearchParams = new URLSearchParams('request_id=req-1')

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

jest.mock('react-router-dom', () => ({
  ...jest.requireActual<typeof import('react-router-dom')>('react-router-dom'),
  useSearchParams: () => [mockSearchParams],
}))

jest.mock('pages/ExtensionPasskeyAuthPopUp/useExternallyConnectableExtensionId', () => ({
  useExternallyConnectableExtensionId: () => TRUSTED_CHROME_EXTENSION_IDS.local,
}))

jest.mock('uniswap/src/features/telemetry/send', () => ({
  sendAnalyticsEvent: jest.fn(),
}))

jest.mock('uniswap/src/features/passkey/passkey', () => ({
  authenticatePasskey: jest.fn(),
}))

jest.mock('uniswap/src/features/telemetry/Trace', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

jest.mock('utilities/src/time/timing', () => ({
  useTimeout: (callback: () => void, ms = 0): (() => void) => {
    const id = setTimeout(callback, ms)
    return () => {
      clearTimeout(id)
    }
  },
}))

jest.mock('ui/src', () => {
  const React = jest.requireActual<typeof import('react')>('react')
  const Passthrough = ({
    children,
    testID,
  }: {
    children?: React.ReactNode
    testID?: string
  }) => React.createElement('div', testID ? { 'data-testid': testID } : null, children)
  return {
    Anchor: ({
      children,
      href,
      target,
      rel,
    }: {
      children?: React.ReactNode
      href?: string
      target?: string
      rel?: string
    }) => React.createElement('a', { href, target, rel }, children),
    Button: ({
      children,
      isDisabled,
      testID,
    }: {
      children?: React.ReactNode
      isDisabled?: boolean
      testID?: string
    }) =>
      React.createElement(
        'button',
        {
          disabled: Boolean(isDisabled),
          type: 'button',
          ...(testID ? { 'data-testid': testID } : {}),
        },
        children,
      ),
    Flex: Passthrough,
    SpinningLoader: () => React.createElement('span', { 'data-testid': 'spinner' }),
    Text: ({ children }: { children?: React.ReactNode }) => React.createElement('span', null, children),
  }
})

jest.mock('ui/src/components/icons/Passkey', () => ({
  Passkey: () => null,
}))

jest.mock('ui/src/components/icons/UniswapLogo', () => ({
  UniswapLogo: () => null,
}))

jest.mock('components/Icons/EnvelopeHeart', () => ({
  EnvelopeHeartIcon: () => null,
}))

/** Minimal Extensions API surface used by ExtensionPasskeyAuthPopUp (jsdom has no chrome). */
function ensureChromeRuntimeForTests(): void {
  if (typeof globalThis.chrome?.runtime?.sendMessage === 'function') {
    return
  }
  Object.defineProperty(globalThis, 'chrome', {
    configurable: true,
    writable: true,
    value: {
      runtime: {
        sendMessage(
          extensionId: string | null | undefined,
          message: unknown,
          optionsOrCallback?: chrome.runtime.MessageOptions | ((response: unknown) => void),
          maybeCallback?: (response: unknown) => void,
        ): void {
          void extensionId
          void message
          void optionsOrCallback
          void maybeCallback
        },
      },
    },
  })
}

function installChromeRuntimeSendMessageMock(
  implementation: (
    extensionId: string,
    message: unknown,
    responseCallback?: (response: unknown) => void,
  ) => void,
): jest.SpyInstance {
  ensureChromeRuntimeForTests()
  return jest.spyOn(chrome.runtime, 'sendMessage').mockImplementation((
    extensionId: string | null | undefined,
    message: unknown,
    optionsOrCallback?: chrome.runtime.MessageOptions | ((response: unknown) => void),
    maybeCallback?: (response: unknown) => void,
  ): void => {
    if (typeof extensionId !== 'string') {
      return
    }
    const responseCallback =
      typeof optionsOrCallback === 'function' ? optionsOrCallback : maybeCallback
    implementation(extensionId, message, responseCallback)
  })
}

function withChromeRuntimeUnavailable(run: () => Promise<void>): Promise<void> {
  ensureChromeRuntimeForTests()
  const runtime = chrome.runtime
  Object.defineProperty(chrome, 'runtime', {
    configurable: true,
    value: undefined,
  })
  return run().finally(() => {
    Object.defineProperty(chrome, 'runtime', {
      configurable: true,
      value: runtime,
    })
  })
}

describe('ExtensionPasskeyAuthPopUp', () => {
  let sendMessageSpy: jest.SpyInstance | undefined

  beforeAll(() => {
    ensureChromeRuntimeForTests()
  })

  beforeEach(() => {
    jest.useFakeTimers()
    mockSearchParams = new URLSearchParams('request_id=req-1')
    jest.mocked(sendAnalyticsEvent).mockClear()
    sendMessageSpy = undefined
    ensureChromeRuntimeForTests()
  })

  afterEach(() => {
    sendMessageSpy?.mockRestore()
    jest.useRealTimers()
  })

  it('should deny when chrome.runtime is unavailable', async () => {
    await withChromeRuntimeUnavailable(async () => {
      render(<ExtensionPasskeyAuthPopUp />)

      const denial = await screen.findByTestId(TestID.ExtensionPasskeyAuthPopUpDenial)
      expect(denial).toHaveTextContent('extensionPasskeyLogInPopUp.extensionUnavailable')
      await waitFor(() => {
        expect(sendAnalyticsEvent).toHaveBeenCalledWith(
          InterfaceEventNameLocal.ExtensionPasskeySignInReferrerDenied,
          expect.objectContaining({
            denialReason: ExtensionPasskeySignInDenialReason.ExtensionUnavailable,
          }),
        )
      })
    })
  })

  it('should deny when request_id is missing', async () => {
    mockSearchParams = new URLSearchParams()
    sendMessageSpy = installChromeRuntimeSendMessageMock(() => {
      throw new Error('sendMessage should not be called without request_id')
    })

    render(<ExtensionPasskeyAuthPopUp />)

    const denial = await screen.findByTestId(TestID.ExtensionPasskeyAuthPopUpDenial)
    expect(denial).toHaveTextContent('extensionPasskeyLogInPopUp.missingRequestId')
    expect(sendMessageSpy).not.toHaveBeenCalled()
  })

  it('should enable Sign In when Extension responds with PasskeyRequest', async () => {
    sendMessageSpy = installChromeRuntimeSendMessageMock((_extensionId, _message, responseCallback) => {
      responseCallback?.({
        type: ExtensionToInterfaceRequestType.PasskeyRequest,
        requestId: 'req-1',
        challengeJson: '{"challenge":"abc"}',
      })
    })

    render(<ExtensionPasskeyAuthPopUp />)

    expect(await screen.findByTestId(TestID.ExtensionPasskeyAuthPopUp)).toBeInTheDocument()
    expect(await screen.findByTestId(TestID.ExtensionPasskeyAuthPopUpSignIn)).toBeEnabled()
    expect(sendMessageSpy).toHaveBeenCalledWith(
      TRUSTED_CHROME_EXTENSION_IDS.local,
      expect.objectContaining({ type: 'PasskeySignInFlowOpened', requestId: 'req-1' }),
      expect.any(Function),
    )
  })

  it('should deny on verification timeout while still verifying', async () => {
    sendMessageSpy = installChromeRuntimeSendMessageMock(() => {
      // never invoke responseCallback
    })

    render(<ExtensionPasskeyAuthPopUp />)

    await act(async () => {
      jest.advanceTimersByTime(3000)
    })

    const denial = await screen.findByTestId(TestID.ExtensionPasskeyAuthPopUpDenial)
    expect(denial).toHaveTextContent('extensionPasskeyLogInPopUp.verificationTimedOut')
  })

  it('should deny when Extension response fails schema', async () => {
    sendMessageSpy = installChromeRuntimeSendMessageMock((_extensionId, _message, responseCallback) => {
      responseCallback?.({ type: ExtensionToInterfaceRequestType.PasskeyRequest })
    })

    render(<ExtensionPasskeyAuthPopUp />)

    const denial = await screen.findByTestId(TestID.ExtensionPasskeyAuthPopUpDenial)
    expect(denial).toHaveTextContent('extensionPasskeyLogInPopUp.invalidExtensionResponse')
  })
})
