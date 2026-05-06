/* eslint-env node */
/**
 * Cypress **browser** E2E hooks (network intercepts, Hardhat lifecycle). Loaded from `cypress/support/e2e.ts`.
 *
 * This is **not** the same layer as Jest:
 * - **Jest (unit/integration):** `src/setupEnv.ts` → `src/setupTests.ts` → `setupTests.core` +
 *   `config/jest-presets/jest/setup.js` (via `jest-preset.js` / `apps/web/jest.config.cjs` + craco). That path
 *   sets jsdom, RN mocks, `jest.mock`, etc. — only applicable inside Jest.
 * - **Cypress Node:** `cypress.config.ts` loads repo `.env.defaults` (same file as `setupEnv.ts`) before `baseUrl`.
 * - **Here (Cypress):** only concerns that apply while driving the real app in a browser (cy.intercept, Hardhat).
 * - **Jest snapshot serializers** (e.g. MOB-2826 + Tamagui Web `registerWebSnapshotSerializers.cjs`): Cypress E2E uses
 *   Mocha, not Jest — there is no `expect.addSnapshotSerializer` hook here; parity is documented only.
 *
 * Do not import `setupEnv` / `setupTests.core` here; wrong runtime and would not run the app correctly.
 */
import { CyHttpMessages } from 'cypress/types/net-stubbing'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { AmplitudeCachedEvent } from '../plugins/e2eHarnessTasks'
import { revertHardhat, setupHardhat } from '../utils'
import { primeMergedCyEnv } from './cyEnvPriming'

export function registerSetupTests() {
  beforeEach(() => {
    primeMergedCyEnv()
    cy.task('e2eHarnessResetAmplitude', undefined, { log: false })
    cy.task('e2eHarnessResetGraphql', undefined, { log: false })

    // Many API calls enforce that requests come from our app, so we must mock Origin and Referer.
    cy.intercept('*', (req) => {
      req.headers['referer'] = 'https://app.uniswap.org'
      req.headers['origin'] = 'https://app.uniswap.org'
    })

    // Network RPCs are disabled for cypress tests - calls should be routed through the connected wallet instead.
    cy.intercept(/infura.io/, { statusCode: 404 })
    cy.intercept(/quiknode.pro/, { statusCode: 404 })

    // Log requests to hardhat.
    cy.intercept(/:8545/, logJsonRpc)

    // Mock analytics responses to avoid analytics in tests.
    cy.intercept('https://metrics.interface.gateway.uniswap.org/v1/amplitude-proxy', (req) => {
      const requestBody = JSON.stringify(req.body)
      const byteSize = new Blob([requestBody]).size
      req.alias = 'amplitude'
      const events = (req.body?.events ?? []) as AmplitudeCachedEvent[]
      return cy.task('e2eHarnessAppendAmplitudeEvents', events, { log: false }).then(() => {
        req.reply(
          JSON.stringify({
            code: 200,
            server_upload_time: Date.now(),
            payload_size_bytes: byteSize,
            events_ingested: events.length,
          }),
          {
            'origin-country': 'US',
          },
        )
      })
    })

    // Mock statsig to allow us to mock flags.
    cy.intercept(/statsig/, { statusCode: 409 })

    // Mock graphql ops required by TokenSelector
    cy.interceptGraphqlOperation('PortfolioBalances', 'portfolio_balances.json')
    cy.interceptGraphqlOperation('QuickTokenBalancesWeb', 'quick_token_balances.json')
    cy.interceptGraphqlOperation('TopTokens', 'top_tokens.json')
    cy.interceptGraphqlOperation('TokenProjects', 'token_projects.json')
  })

  // Reset hardhat between suites to ensure isolation.
  // This resets the fork, as well as options like automine.
  before(() => cy.hardhat().then((hardhat) => hardhat.reset(UniverseChainId.Mainnet)))

  // Reverts hardhat between tests to ensure isolation.
  // This reverts the fork, but not options like automine.
  setupHardhat()
  beforeEach(revertHardhat)
}

function logJsonRpc(req: CyHttpMessages.IncomingHttpRequest) {
  req.alias = req.body.method
  const log = Cypress.log({
    autoEnd: false,
    name: req.body.method,
    message: req.body.params?.map((param: any) =>
      typeof param === 'object' ? '{...}' : param?.toString().substring(0, 10),
    ),
  })
  req.on('after:response', (res) => {
    if (res.statusCode === 200) {
      log.end()
    } else {
      log.error(new Error(`${res.statusCode}: ${res.statusMessage}`))
    }
  })
}
