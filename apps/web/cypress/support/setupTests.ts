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
import { getGraphqlHttpMountPath } from 'uniswap/src/utils/graphqlHttpPath'
import type { AmplitudeCachedEvent } from '../plugins/e2eHarnessTasks'
import {
  appendAmplitudeEvents,
  registerGraphqlFixture,
  resetAmplitudeEvents,
  resetGraphqlFixtures,
  resolveGraphqlFixture,
} from './e2eHarnessBridge'
import { revertHardhat, setupHardhat, HARDHAT_TIMEOUT } from '../utils'
import { primeMergedCyEnv } from './cyEnvPriming'
import { suiteHasActiveTests } from '../utils/suiteHasActiveTests'

export function registerSetupTests() {
  // Register network stubs once per spec — repeating `cy.intercept('*')` in beforeEach stacks handlers
  // and can stall `cy.visit` on retries (handlers run for every request including document load).
  before(() => {
    cy.intercept('*', (req) => {
      req.headers['referer'] = 'https://app.uniswap.org'
      req.headers['origin'] = 'https://app.uniswap.org'
    })

    cy.intercept(/infura.io/, { statusCode: 404 })
    cy.intercept(/quiknode.pro/, { statusCode: 404 })

    cy.intercept(/:8545/, logJsonRpc)

    cy.intercept('https://metrics.interface.gateway.uniswap.org/v1/amplitude-proxy', (req) => {
      const requestBody = JSON.stringify(req.body)
      const byteSize = new Blob([requestBody]).size
      req.alias = 'amplitude'
      const events = (req.body?.events ?? []) as AmplitudeCachedEvent[]
      appendAmplitudeEvents(events)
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

    const graphqlPath = getGraphqlHttpMountPath()
    cy.intercept({ method: 'POST', url: `**${graphqlPath}` }, (req) => {
      req.headers['origin'] = 'https://app.uniswap.org'
      const op = req.body?.operationName as string | undefined
      if (op) {
        req.alias = op
      }
      const fixturePath = resolveGraphqlFixture(op)
      if (fixturePath) {
        req.reply({ fixture: fixturePath })
      } else {
        req.continue()
      }
    })
  })

  beforeEach(() => {
    primeMergedCyEnv()
    resetAmplitudeEvents()
    resetGraphqlFixtures()
    cy.task('e2eHarnessResetAmplitude', undefined, { log: false })
    cy.task('e2eHarnessResetGraphql', undefined, { log: false })

    // Mock graphql ops required by TokenSelector (sync bridge — no cy.task in intercept callbacks).
    registerGraphqlFixture('PortfolioBalances', 'portfolio_balances.json')
    registerGraphqlFixture('QuickTokenBalancesWeb', 'quick_token_balances.json')
    registerGraphqlFixture('TopTokens', 'top_tokens.json')
    registerGraphqlFixture('TokenProjects', 'token_projects.json')
  })

  // Reset hardhat between suites to ensure isolation.
  // Skip for fully migrated specs (`describe.skip` only) — support `before` still runs per file.
  before(function () {
    if (!suiteHasActiveTests(this.test?.parent)) {
      return undefined
    }
    return cy
      .hardhat()
      .then({ timeout: HARDHAT_TIMEOUT }, (hardhat) => hardhat.reset(UniverseChainId.Mainnet))
  })

  // Reverts hardhat between tests to ensure isolation.
  // This reverts the fork, but not options like automine.
  setupHardhat()
  beforeEach(function () {
    if (!suiteHasActiveTests(this.test?.parent)) {
      return undefined
    }
    return revertHardhat.call(this)
  })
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
