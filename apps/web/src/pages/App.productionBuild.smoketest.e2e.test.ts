import { expect } from 'playwright/fixtures'
import { smokeTest } from 'playwright/fixtures/smokeSerialPage'
import { SMOKE_E2E_NAV_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  getBackendHealth,
  postBackendJson,
  resolveE2eBackendOrigin,
} from 'playwright/utils/backendParitySmoke'
import {
  findBackendDiaryByIssueCode,
  hasBackendDiaryArtifacts,
  readAmplitudeDiarySummary,
} from 'playwright/utils/backendDiaryAssert'

/**
 * Production CRA build + static serve (`PLAYWRIGHT_PRODUCTION_BUILD=1`).
 * API probes hit backend :4000 directly (no setupProxy). UI probes use static shell on :3000.
 */
smokeTest.describe('App production build smoke', () => {
  smokeTest.describe.configure({ mode: 'serial' })

  smokeTest('backend /health is reachable from production-build stack', async ({ request }) => {
    const { status, body } = await getBackendHealth(request)
    expect(status).toBe(200)
    expect(body).toEqual({ ok: true })
  })

  smokeTest('gas-fee and trading quote routes mounted on backend', async ({ request }) => {
    const gas = await postBackendJson(request, '/api/v1/gas-fee', {})
    expect(gas.status).toBe(400)
    expect((gas.body as { errorCode?: string }).errorCode).toBe('RequestValidationError')

    const quote = await postBackendJson(request, '/api/trading/v1/quote', {
      tokenInChainId: 1,
      tokenOutChainId: 1,
    })
    expect(quote.status).toBe(400)
    expect((quote.body as { errorCode?: string }).errorCode).toBe('RequestValidationError')
  })

  smokeTest('production shell serves index.html', async ({ smokePage }) => {
    await smokePage.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(smokePage).toHaveURL(/\//, { timeout: SMOKE_E2E_NAV_TIMEOUT_MS })
    await expect(smokePage.locator('#root')).toBeAttached({ timeout: SMOKE_E2E_NAV_TIMEOUT_MS })
  })

  smokeTest('logs resolved backend origin for dev/prod parity debugging', async () => {
    expect(resolveE2eBackendOrigin()).toMatch(/^http:\/\//)
  })

  smokeTest('amplitude proxy + trading probe leave backend diary under shared run dir', async ({
    request,
  }) => {
    const amp = await postBackendJson(request, '/v1/amplitude-proxy/', {
      events: [{ event_type: 'ProductionSmokeProbe', event_properties: { hash: '0xsmoke' } }],
    })
    expect(amp.status).toBe(200)

    expect(hasBackendDiaryArtifacts()).toBe(true)
    expect(findBackendDiaryByIssueCode('AMPLITUDE_PROXY_INGEST').length).toBeGreaterThan(0)

    const amplitude = readAmplitudeDiarySummary()
    expect(amplitude.proxyIngestCount).toBeGreaterThan(0)
    expect(amplitude.proxyEventTypes).toContain('ProductionSmokeProbe')
  })
})
