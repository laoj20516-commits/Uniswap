/**
 * Resolve `NODE_ENV` the same way backend Joi config defaults it.
 * Scripts / Playwright workers that import GraphQL config without injecting
 * `NODE_ENV` must not see `undefined` (mis-routes prod vs dev subgraph selection).
 */
export type RuntimeNodeEnv = 'development' | 'production' | 'test'

export function resolveRuntimeNodeEnv(raw?: string | null): RuntimeNodeEnv {
  const value = raw === undefined ? process.env.NODE_ENV : raw
  if (value === 'production' || value === 'development' || value === 'test') {
    return value
  }
  return 'development'
}
