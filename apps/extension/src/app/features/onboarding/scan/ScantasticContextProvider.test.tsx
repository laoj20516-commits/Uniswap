import { render, waitFor } from '@testing-library/react'
import {
  ScantasticContextProvider,
  useScantasticContext,
} from 'src/app/features/onboarding/scan/ScantasticContextProvider'

const mockNavigate = jest.fn()

jest.mock('src/app/features/onboarding/OnboardingSteps', () => ({
  useOnboardingSteps: () => ({ isResetting: false }),
}))

jest.mock('src/app/navigation/state', () => ({
  navigate: (...args: unknown[]) => mockNavigate(...args),
}))

jest.mock('uniswap/src/constants/urls', () => ({
  uniswapUrls: { scantasticApiUrl: 'http://127.0.0.1:4000/v2/scantastic' },
}))

function Probe(): JSX.Element {
  const { isLoadingUUID, sessionUUID, publicKey, expirationTimestamp } = useScantasticContext()
  return (
    <div>
      <span data-testid="loading">{String(isLoadingUUID)}</span>
      <span data-testid="uuid">{sessionUUID ?? ''}</span>
      <span data-testid="alg">{publicKey?.alg ?? ''}</span>
      <span data-testid="expiry">{String(expirationTimestamp)}</span>
    </div>
  )
}

describe('ScantasticContextProvider', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  // Real RSA-OAEP-SHA256 4096-bit keygen (production `KEY_PARAMS`) runs inside the provider effect.
  it('should create a keypair, fetch /uuid, and expose the session', async () => {
    const expiresAtInSeconds = Math.floor(Date.now() / 1000) + 1200
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        uuid: '6ba7b810-9dad-41d1-80b4-00c04fd430c8',
        expiresAtInSeconds,
      }),
    })

    const { getByTestId } = render(
      <ScantasticContextProvider>
        <Probe />
      </ScantasticContextProvider>,
    )

    await waitFor(() => expect(getByTestId('loading')).toHaveTextContent('false'), {
      timeout: 60_000,
    })
    expect(global.fetch).toHaveBeenCalledWith('http://127.0.0.1:4000/v2/scantastic/uuid', {
      method: 'POST',
      headers: { Accept: 'application/json' },
    })
    expect(getByTestId('uuid')).toHaveTextContent('6ba7b810-9dad-41d1-80b4-00c04fd430c8')
    expect(getByTestId('alg')).toHaveTextContent('RSA-OAEP-256')
    expect(getByTestId('expiry')).toHaveTextContent(String(expiresAtInSeconds * 1000))
  }, 120_000)
})
