import { waitFor } from '@testing-library/react'
import { InitiatePasskeyAuth } from 'src/app/features/onboarding/import/InitiatePasskeyAuth'
import { render } from 'src/test/test-utils'
import {
  ExtensionToInterfaceRequestType,
  InterfaceToExtensionRequestType,
} from 'uniswap/src/extension/messagePassing/types/requests'

const mockFetchChallengeRequest = jest.fn()
const mockOpenPopupWindow = jest.fn()
const mockCloseWindow = jest.fn()
const mockNavigate = jest.fn()
const mockImportWithCredential = jest.fn()
const mockGoToNextStep = jest.fn()
const mockUseLocation = jest.fn()

type ExternalMessageListener = Parameters<typeof chrome.runtime.onMessageExternal.addListener>[0]

const externalListeners: ExternalMessageListener[] = []

jest.mock('react-router-dom', () => ({
  ...jest.requireActual<typeof import('react-router-dom')>('react-router-dom'),
  Navigate: ({ to }: { to: string }) => <div data-testid="navigate" data-to={to} />,
  useLocation: () => mockUseLocation(),
}))

jest.mock('src/app/features/onboarding/OnboardingStepsContext', () => ({
  useOnboardingSteps: () => ({ goToNextStep: mockGoToNextStep }),
}))

jest.mock('src/app/features/onboarding/import/PasskeyImportContextProvider', () => ({
  usePasskeyImportContext: () => ({ importWithCredential: mockImportWithCredential }),
}))

jest.mock('src/app/navigation/state', () => ({
  navigate: (...args: unknown[]) => mockNavigate(...args),
}))

jest.mock('src/app/navigation/utils', () => ({
  openPopupWindow: (...args: unknown[]) => mockOpenPopupWindow(...args),
  closeWindow: (...args: unknown[]) => mockCloseWindow(...args),
  bringWindowToFront: jest.fn(),
}))

jest.mock('uniswap/src/data/rest/embeddedWallet/requests', () => ({
  fetchChallengeRequest: (...args: unknown[]) => mockFetchChallengeRequest(...args),
}))

jest.mock('uniswap/src/features/passkey/hooks/useEmbeddedWalletBaseUrl', () => ({
  useEmbeddedWalletBaseUrl: () => 'http://localhost:3000',
}))

jest.mock('utilities/src/time/timing', () => ({
  ...jest.requireActual<typeof import('utilities/src/time/timing')>('utilities/src/time/timing'),
  useInterval: () => undefined,
}))

jest.mock('uuid', () => ({
  v4: () => 'fixed-request-id',
}))

describe('InitiatePasskeyAuth', () => {
  let addListenerSpy: jest.SpyInstance
  let removeListenerSpy: jest.SpyInstance

  beforeEach(() => {
    externalListeners.length = 0
    mockUseLocation.mockReturnValue({ state: { importPasskey: true } })
    mockFetchChallengeRequest.mockResolvedValue({ challengeOptions: '{"challenge":"c1"}' })
    mockOpenPopupWindow.mockResolvedValue({ id: 42 })
    mockCloseWindow.mockReset()
    mockNavigate.mockReset()
    mockImportWithCredential.mockReset()
    mockGoToNextStep.mockReset()
    Object.defineProperty(chrome.runtime, 'id', {
      configurable: true,
      value: 'test-extension-id',
    })

    addListenerSpy = jest
      .spyOn(chrome.runtime.onMessageExternal, 'addListener')
      .mockImplementation((listener: ExternalMessageListener) => {
        externalListeners.push(listener)
      })
    removeListenerSpy = jest
      .spyOn(chrome.runtime.onMessageExternal, 'removeListener')
      .mockImplementation(() => undefined)
  })

  afterEach(() => {
    addListenerSpy.mockRestore()
    removeListenerSpy.mockRestore()
  })

  it('should respond PasskeyRequest after PasskeySignInFlowOpened', async () => {
    render(<InitiatePasskeyAuth />)

    await waitFor(() => {
      expect(mockFetchChallengeRequest).toHaveBeenCalled()
      expect(mockOpenPopupWindow).toHaveBeenCalledWith(
        expect.objectContaining({
          url: 'http://localhost:3000/auth/passkey/extension?request_id=fixed-request-id&extensionIdOverride=test-extension-id',
        }),
      )
      expect(externalListeners.length).toBeGreaterThanOrEqual(2)
    })

    const sendResponse = jest.fn()
    const sender: chrome.runtime.MessageSender = {}
    for (const listener of externalListeners) {
      listener(
        {
          type: InterfaceToExtensionRequestType.PasskeySignInFlowOpened,
          requestId: 'fixed-request-id',
        },
        sender,
        sendResponse,
      )
    }

    expect(sendResponse).toHaveBeenCalledWith({
      type: ExtensionToInterfaceRequestType.PasskeyRequest,
      requestId: 'fixed-request-id',
      challengeJson: '{"challenge":"c1"}',
    })
  })

  it('should importWithCredential when PasskeyCredentialRetrieved matches requestId', async () => {
    render(<InitiatePasskeyAuth />)

    await waitFor(() => expect(externalListeners.length).toBeGreaterThanOrEqual(2))

    const sender: chrome.runtime.MessageSender = {}
    for (const listener of externalListeners) {
      listener(
        {
          type: InterfaceToExtensionRequestType.PasskeyCredentialRetrieved,
          requestId: 'fixed-request-id',
          credential: 'cred-json',
        },
        sender,
        jest.fn(),
      )
    }

    await waitFor(() => {
      expect(mockCloseWindow).toHaveBeenCalled()
      expect(mockImportWithCredential).toHaveBeenCalledWith('cred-json')
      expect(mockGoToNextStep).toHaveBeenCalled()
    })
  })

  it('should navigate to SelectImportMethod with error when PasskeyCredentialError matches requestId', async () => {
    render(<InitiatePasskeyAuth />)

    await waitFor(() => expect(externalListeners.length).toBeGreaterThanOrEqual(3))

    const sender: chrome.runtime.MessageSender = {}
    for (const listener of externalListeners) {
      listener(
        {
          type: InterfaceToExtensionRequestType.PasskeyCredentialError,
          requestId: 'fixed-request-id',
          error: 'No credential returned',
        },
        sender,
        jest.fn(),
      )
    }

    await waitFor(() => {
      expect(mockCloseWindow).toHaveBeenCalled()
      expect(mockNavigate).toHaveBeenCalledWith(
        expect.stringContaining('select-import-method'),
        expect.objectContaining({
          replace: true,
          state: { showErrorMessage: true },
        }),
      )
    })
  })
})
