/**
 * GraphQL 字段级耗时 profiling（resolver 粒度）。
 *
 * 开启：`GRAPHQL_RESOLVER_PROFILE=1` 或 `true`
 * 仅记录超过 `GRAPHQL_RESOLVER_PROFILE_SLOW_MS` 的字段（默认 50ms），避免刷屏。
 */

import type { ApolloServerPlugin, BaseContext, GraphQLRequestContext } from '@apollo/server'
import { getLogger } from '../../utils/logger.js'
import { formatInterval } from '../../services/time-helpers/index.js'

const logger = getLogger()

function profileEnabled(): boolean {
  return process.env.GRAPHQL_RESOLVER_PROFILE === '1' || process.env.GRAPHQL_RESOLVER_PROFILE === 'true'
}

function slowThresholdMs(): number {
  const raw = process.env.GRAPHQL_RESOLVER_PROFILE_SLOW_MS
  const n = Number.parseInt(String(raw ?? '50'), 10)
  return Number.isFinite(n) && n >= 0 ? n : 50
}

export function createGraphQLFieldPerformancePlugin<TContext extends BaseContext>(): ApolloServerPlugin<TContext> {
  return {
    async requestDidStart(requestContext: GraphQLRequestContext<TContext>) {
      if (!profileEnabled()) {
        return {}
      }
      const opName = requestContext.request.operationName ?? '(anonymous)'
      const reqStart = Date.now()

      return {
        async executionDidStart() {
          return {
            willResolveField({ info }) {
              const fieldName = info.fieldName
              const parentTypeName = info.parentType.name
              const pathStr = info.path?.key != null ? String(info.path.key) : fieldName
              const t0 = Date.now()
              return () => {
                const ms = Date.now() - t0
                const th = slowThresholdMs()
                if (ms < th) {return}
                logger.info('GraphQL field slow', {
                  operationName: opName,
                  parentType: parentTypeName,
                  field: fieldName,
                  path: pathStr,
                  durationMs: ms,
                  duration: formatInterval(ms),
                  sinceRequestStartMs: Date.now() - reqStart,
                })
              }
            },
          }
        },
      }
    },
  }
}
