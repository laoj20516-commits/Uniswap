/**
 * Optional REST routes for `graphqlStubServer` only (fast Swap-local stack without full `index.ts`).
 *
 * Wallet Cypress E2E uses full backend (`dev:lean` / `index.ts`) — same routes as production.
 * This module is for `dev:graphql-stub:anvil` and `yarn dev:anvil-stack` without `--full-backend`.
 */
import type { Express } from 'express'
import { ensureDevTokenListPath } from './utils/ensureDevTokenListPath.js'
import { getLogger } from './utils/logger.js'

export async function registerGraphqlStubDevParityRoutes(app: Express): Promise<void> {
  ensureDevTokenListPath()

  try {
    const listsRouter = (await import('./routes/lists.js')).default
    app.use('/api/lists', listsRouter)
    getLogger().info('[graphql-stub] Lists API at GET /api/lists/default')
  } catch (e) {
    getLogger().warn('[graphql-stub] Lists API not mounted', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  try {
    const unitagsLocalRouter = (await import('./routes/unitagsLocal.js')).default
    app.use('/api/unitags', unitagsLocalRouter)
    getLogger().info('[graphql-stub] Unitags local API at /api/unitags')
  } catch (e) {
    getLogger().warn('[graphql-stub] Unitags local API not mounted', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  try {
    const trmRouter = (await import('./routes/trm.js')).default
    app.use('/api', trmRouter)
    getLogger().info('[graphql-stub] TRM screen at POST /api/v1/screen')
  } catch (e) {
    getLogger().warn('[graphql-stub] TRM screen not mounted', {
      error: e instanceof Error ? e.message : String(e),
    })
  }
}
