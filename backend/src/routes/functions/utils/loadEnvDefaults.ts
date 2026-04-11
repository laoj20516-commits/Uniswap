import { loadRepoEnvDefaultsOnce } from '../../../config/loadRepoEnvDefaults.js'

/**
 * Ensure repo-root .env.defaults is loaded for functions routes.
 * Delegates to loadRepoEnvDefaultsOnce（与 index / graphql / env 同路径、幂等）。
 */
export function ensureFunctionsEnvDefaultsLoaded(): void {
  loadRepoEnvDefaultsOnce()
}

