import 'cypress-hardhat/lib/browser'

import { Eip1193 } from 'cypress-hardhat/lib/browser/eip1193'
import {
  FeatureFlagClient,
  FeatureFlags,
  getFeatureFlagName,
} from 'uniswap/src/features/gating/flags'
import { ALLOW_ANALYTICS_ATOM_KEY } from 'utilities/src/telemetry/analytics/constants'
import { UserState, initialState } from '../../src/state/user/reducer'
import type { AmplitudeCachedEvent } from '../plugins/e2eHarnessTasks'
import { registerGraphqlFixture, tryConsumeAmplitudeEvent } from './e2eHarnessBridge'
import { wrapHardhatProviderWithWalletParity } from '../utils/hardhatWalletParity'
import { primeMergedCyEnv } from './cyEnvPriming'
import { setInitialUserState } from '../utils/user-state'

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Cypress {
    interface ApplicationWindow {
      ethereum: Eip1193
      /** Set in cy.visit `onBeforeLoad` before `window.Cypress` is guaranteed (see CypressHardhatAutoConnect). */
      __UNISWAP_E2E_EAGERLY_CONNECT__?: boolean
    }
    interface Chainable<Subject> {
      /**
       * Wait for a specific event to be sent to amplitude. If the event is found, the subject will be the event.
       *
       * @param {string} eventName - The type of the event to search for e.g. SwapEventName.SWAP_TRANSACTION_COMPLETED
       * @param {number} timeout - The maximum amount of time (in ms) to wait for the event.
       * @returns {Chainable<Subject>}
       */
      waitForAmplitudeEvent(eventName: string, requiredProperties?: string[]): Chainable<Subject>
      /**
       * Intercepts a specific graphql operation and responds with the given fixture.
       * @param {string} operationName - The name of the graphql operation to intercept.
       * @param {string} fixturePath - The path to the fixture to respond with.
       */
      interceptGraphqlOperation(operationName: string, fixturePath: string): Chainable<Subject>
      /**
       * Intercepts a quote request and responds with the given fixture.
       * @param {string} fixturePath - The path to the fixture to respond with.
       */
      interceptQuoteRequest(fixturePath: string): Chainable<Subject>
      /**
       * Intercepts Connect REST ListPositions for mini-portfolio Pools tab (open + closed queries).
       */
      interceptListPositions(options?: {
        openFixture?: string
        closedFixture?: string
      }): Chainable<Subject>
      /**
       * Re-read merged `defineConfig({ env })` into the command queue for this spec (allowCypressEnv: false).
       * Call inside a single `it()` when you need a fresh `cy.env(...)` snapshot after config/env changes.
       */
      primeMergedCyEnv(): Chainable<Record<string, string>>
    }
    interface Cypress {
      eagerlyConnect?: boolean
    }
    interface VisitOptions {
      featureFlags?: Array<{ flag: FeatureFlags; value: boolean }>
      /**
       * Initial user state.
       * @default {@link initialState}
       */
      userState?: Partial<UserState>
      /**
       * If false, prevents the app from eagerly connecting to the injected provider.
       * @default true
       */
      eagerlyConnect?: false
    }
  }
}

export function registerCommands() {
  Cypress.Commands.add('primeMergedCyEnv', () => primeMergedCyEnv())

  // sets up the injected provider to be a mock ethereum provider with the given mnemonic/index
  // eslint-disable-next-line no-undef
  Cypress.Commands.overwrite(
    'visit',
    (
      original,
      url: string | Partial<Cypress.VisitOptions>,
      options?: Partial<Cypress.VisitOptions>,
    ) => {
      if (typeof url !== 'string') {
        throw new Error('Invalid arguments. The first argument to cy.visit must be the path.')
      }

      // Parse overrides
      const flagsOn: FeatureFlags[] = []
      const flagsOff: FeatureFlags[] = []
      options?.featureFlags?.forEach((f) => {
        if (f.value) {
          flagsOn.push(f.flag)
        } else {
          flagsOff.push(f.flag)
        }
      })

      // Format into URL parameters
      const overrideParams = new URLSearchParams()
      if (flagsOn.length > 0) {
        overrideParams.append(
          'featureFlagOverride',
          flagsOn.map((flag) => getFeatureFlagName(flag, FeatureFlagClient.Web)).join(','),
        )
      }
      if (flagsOff.length > 0) {
        overrideParams.append(
          'featureFlagOverrideOff',
          flagsOff.map((flag) => getFeatureFlagName(flag, FeatureFlagClient.Web)).join(','),
        )
      }

      const visitTimeout = options?.timeout ?? 90_000
      const eagerlyConnect = options?.eagerlyConnect ?? true
      const visitUrl =
        [...overrideParams.entries()].length === 0
          ? url
          : url.includes('?')
            ? `${url}&${overrideParams.toString()}`
            : `${url}?${overrideParams.toString()}`

      // cypress-hardhat types: `cy.provider()` takes no args; extend `.then` timeout instead.
      return cy.provider().then({ timeout: visitTimeout + 30_000 }, (provider) =>
        original({
          ...options,
          timeout: visitTimeout,
          url: visitUrl,
          onBeforeLoad(win) {
            options?.onBeforeLoad?.(win)

            setInitialUserState(win, {
              ...initialState,
              ...(options?.userState ?? {}),
            })

            win.ethereum = wrapHardhatProviderWithWalletParity(provider)
            // Cypress may inject `win.Cypress` after `onBeforeLoad`; mirror flag on `window` so
            // `CypressHardhatAutoConnect` can read it on every revisit (see wallet-e2e logs: only
            // the first visit emits `eth_accounts` when this was set only on `win.Cypress`).
            win.__UNISWAP_E2E_EAGERLY_CONNECT__ = eagerlyConnect
            if (win.Cypress) {
              win.Cypress.eagerlyConnect = eagerlyConnect
            }
            win.localStorage.setItem(ALLOW_ANALYTICS_ATOM_KEY, 'true')
            win.localStorage.setItem('showUniswapExtensionLaunchAtom', 'false')
          },
        }),
      )
    },
  )

  Cypress.Commands.add('waitForAmplitudeEvent', (eventName, requiredProperties) => {
    function findAndDiscardEventsUpToTarget(): Cypress.Chainable<AmplitudeCachedEvent> {
      const event = tryConsumeAmplitudeEvent({ eventName, requiredProperties })
      if (event) {
        return cy.wrap(event)
      }
      return cy.wait('@amplitude').then(findAndDiscardEventsUpToTarget)
    }
    return findAndDiscardEventsUpToTarget()
  })

  Cypress.Commands.add('interceptGraphqlOperation', (operationName, fixturePath) => {
    registerGraphqlFixture(operationName, fixturePath)
  })

  Cypress.Commands.add('interceptQuoteRequest', (fixturePath) => {
    return cy.intercept({ method: 'POST', url: '**/v2/quote' }, (req) => {
      req.headers['origin'] = 'https://app.uniswap.org'
      req.reply({ fixture: fixturePath })
    })
  })

  Cypress.Commands.add('interceptListPositions', (options = {}) => {
    const openFixture = options.openFixture ?? 'mini-portfolio/list_positions_open.json'
    const closedFixture = options.closedFixture ?? 'mini-portfolio/list_positions_empty.json'

    function isClosedListPositionsRequest(body: unknown): boolean {
      if (!body || typeof body !== 'object') {
        return false
      }
      const statuses = (body as { positionStatuses?: unknown }).positionStatuses
      if (!Array.isArray(statuses)) {
        return false
      }
      return statuses.some((status) => String(status).includes('CLOSED'))
    }

    return cy.intercept('POST', '**/v2/pools.v1.PoolsService/ListPositions', (req) => {
      req.reply({
        fixture: isClosedListPositionsRequest(req.body) ? closedFixture : openFixture,
      })
    })
  })
}
