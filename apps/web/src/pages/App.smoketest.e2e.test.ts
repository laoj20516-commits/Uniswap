import { expect } from 'playwright/fixtures'
import { smokeTest } from 'playwright/fixtures/smokeSerialPage'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import {
  parseEmbeddedWalletChallengeBody,
  postEmbeddedWalletChallengeSmoke,
  postEmbeddedWalletCreateWalletExistingPasskeySmoke,
  postEmbeddedWalletDisconnectSmoke,
} from 'playwright/utils/embeddedWalletLocalStub'
import {
  expectLandingWithCanonicalSmoke,
  expectStatsigSmokeHealthy,
} from 'playwright/utils/e2eSmokeNavigation'

const LANDING_WITH_INTRO = withEagerlyConnectDisabled('/?intro=true')

smokeTest.describe('App smoke', () => {
  smokeTest.describe.configure({ mode: 'serial' })

  smokeTest('embedded wallet local stub Challenge returns WebAuthn options via /v2 proxy', async ({
    request,
  }) => {
    const response = await postEmbeddedWalletChallengeSmoke(request)
    expect(response.ok()).toBe(true)

    const body = (await response.json()) as { challengeOptions: string }
    const { challengeOptions } = parseEmbeddedWalletChallengeBody(body)
    expect(typeof challengeOptions.challenge).toBe('string')
    expect(challengeOptions.challenge?.length).toBeGreaterThan(0)
    expect(challengeOptions.rp?.id).toBe('localhost')
  })

  smokeTest('embedded wallet local stub DisconnectWallet succeeds via /v2 proxy', async ({ request }) => {
    const response = await postEmbeddedWalletDisconnectSmoke(request)
    expect(response.ok()).toBe(true)
    const body = await response.json()
    expect(body).toEqual({})
  })

  smokeTest('embedded wallet local stub CreateWallet rejects existing passkey (webauthn.get)', async ({
    request,
  }) => {
    const { challengeResponse, createWalletResponse } =
      await postEmbeddedWalletCreateWalletExistingPasskeySmoke(request)

    expect(challengeResponse.ok()).toBe(true)
    expect(createWalletResponse.status()).toBe(400)

    const body = (await createWalletResponse.json()) as {
      code?: string
      stubErrorCode?: string
      hint?: string
      message?: string
    }
    expect(body.code).toBe('INVALID_ARGUMENT')
    expect(body.stubErrorCode).toBe('AUTH_CREDENTIAL_ON_CREATE_WALLET')
    expect(body.hint).toContain('Create a new passkey')
    expect(body.message).toContain('existing passkey')
  })

  smokeTest('statsig initialize payload includes swap-page layer configs', async ({ request }) => {
    const response = await request.post('/v1/statsig-proxy/initialize', {
      data: {
        user: { userID: 'playwright-smoke', statsigEnvironment: { tier: 'development' } },
        hash: 'djb2',
        deltasResponseRequested: false,
      },
    })
    expect(response.ok()).toBe(true)
    const body = (await response.json()) as {
      feature_gates: Record<string, unknown>
      layer_configs: Record<string, { value: Record<string, unknown> }>
    }
    expect(Object.keys(body.feature_gates).length).toBeGreaterThan(0)
    expect(body.layer_configs['swap-page']?.value).toMatchObject({
      inputEnabled: false,
      outputEnabled: true,
      updatedPriceUX: false,
    })
  })

  smokeTest('gas-fee route is mounted via setupProxy (POST /api/v1/gas-fee not 404)', async ({ request }) => {
    const response = await request.post('/api/v1/gas-fee', { data: {} })
    expect(response.status()).toBe(400)
    const body = (await response.json()) as { errorCode?: string }
    expect(body.errorCode).toBe('RequestValidationError')
  })

  smokeTest('trading quote route is mounted via setupProxy (POST /api/trading/v1/quote not 404)', async ({
    request,
  }) => {
    const response = await request.post('/api/trading/v1/quote', {
      data: { tokenInChainId: 1, tokenOutChainId: 1 },
    })
    expect(response.status()).toBe(400)
    const body = (await response.json()) as { errorCode?: string }
    expect(body.errorCode).toBe('RequestValidationError')
  })

  smokeTest('landing canonical and swap statsig dev overrides', async ({ smokePage }) => {
    await expectLandingWithCanonicalSmoke(smokePage, LANDING_WITH_INTRO)
    await expectStatsigSmokeHealthy(smokePage)
  })
})
