/**
 * RTL coverage for `PasskeyGenerationModal`.
 * Full WebAuthn + embedded wallet + unitags signup: `GetStarted.e2e.test.ts` and
 * `src/playwright/fixtures/embeddedWalletPasskeySignup.ts`.
 */
import { PasskeyGenerationModal } from 'components/NavBar/DownloadApp/Modal/PasskeyGeneration'
import userEvent from '@testing-library/user-event'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { ElementName, ModalName } from 'uniswap/src/features/telemetry/events'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { analytics } from 'utilities/src/telemetry/analytics/analytics'
import { SharedEventName } from '@uniswap/analytics-events'

jest.mock('utils/isIFramed', () => ({
  isIFramed: () => false,
}))

beforeEach(() => {
  window.matchMedia = jest.fn().mockImplementation(() => ({
    matches: false,
    media: '',
    onchange: null,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }))
  jest.spyOn(analytics, 'sendEvent').mockImplementation(() => {})
})

afterEach(() => {
  jest.restoreAllMocks()
})

function renderPasskeyModal(overrides?: {
  unitag?: string
  setPage?: jest.Mock
  onClose?: jest.Mock
  goBack?: jest.Mock
}) {
  const setPage = overrides?.setPage ?? jest.fn()
  const onClose = overrides?.onClose ?? jest.fn()
  const goBack = overrides?.goBack ?? jest.fn()
  return renderAndFlush(
    <PasskeyGenerationModal
      unitag={overrides?.unitag ?? 'testunitag'}
      setPage={setPage}
      onClose={onClose}
      goBack={goBack}
    />,
  )
}

describe('PasskeyGenerationModal', () => {
  it('renders passkey onboarding copy from real i18n', async () => {
    await renderPasskeyModal()

    expect(screen.getByText('Secure your account')).toBeVisible()
    expect(
      screen.getByText(
        'Passkeys allow you to quickly and securely access your account using just your face or fingerprint.',
      ),
    ).toBeVisible()
    expect(screen.getByText('Create your passkey')).toBeVisible()
  })

  it('renders learn-more link with real help URL, label, and test id', async () => {
    await renderPasskeyModal()

    const link = screen.getByTestId(TestID.CreatePasskeyLearnMore)
    expect(link).toHaveAttribute('href', uniswapUrls.helpArticleUrls.passkeysInfo)
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link).toHaveAccessibleName('Learn more about passkeys')
  })

  it('logs modal impression via real Trace (analytics.sendEvent)', async () => {
    await renderPasskeyModal()

    expect(analytics.sendEvent).toHaveBeenCalledWith(
      SharedEventName.PAGE_VIEWED,
      expect.objectContaining({
        modal: ModalName.CreatePasskey,
      }),
    )
  })

  it('invokes goBack when back control is activated', async () => {
    const goBack = jest.fn()
    const user = userEvent.setup()
    await renderPasskeyModal({ goBack })

    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(goBack).toHaveBeenCalledTimes(1)
  })

  it('invokes onClose when close control is used', async () => {
    const onClose = jest.fn()
    const user = userEvent.setup()
    await renderPasskeyModal({ onClose })

    await user.click(screen.getByTestId('get-the-app-close-button'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('logs learn-more element press via Trace when link is clicked', async () => {
    const user = userEvent.setup()
    await renderPasskeyModal()
    ;(analytics.sendEvent as jest.Mock).mockClear()

    await user.click(screen.getByTestId(TestID.CreatePasskeyLearnMore))

    expect(analytics.sendEvent).toHaveBeenCalledWith(
      SharedEventName.ELEMENT_CLICKED,
      expect.objectContaining({
        modal: ModalName.CreatePasskey,
        element: ElementName.OnboardingPasskeyLearnMore,
      }),
    )
  })

  it('exposes Create passkey as an enabled control wired to real useSignInWithPasskey (no stubbed hook)', async () => {
    await renderPasskeyModal({ unitag: 'myunitag' })

    const create = screen.getByTestId(TestID.CreatePasskey)
    expect(create).toBeEnabled()
    expect(create).toHaveAccessibleName('Create your passkey')
  })
})
