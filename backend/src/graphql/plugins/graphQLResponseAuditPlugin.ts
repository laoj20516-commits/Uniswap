/**
 * Apollo Server 插件：对 GraphQL 响应做抽样审计（进阶，低开销）
 *
 * - GRAPHQL_RESPONSE_AUDIT_SAMPLE_RATE：0～1，默认 0（关闭）。例如 0.05 表示约 5% 请求。
 * - 单结果响应：无 errors 时断言 data 为 object 或 null；统计序列化体积，超大打 warn。
 * - 增量 / streaming 响应：仅打 debug，不做结构断言。
 */
import type { ApolloServerPlugin, BaseContext, GraphQLRequestContext } from '@apollo/server'
import { getLogger } from '../../utils/logger.js'

function parseSampleRate(): number {
  const raw = process.env.GRAPHQL_RESPONSE_AUDIT_SAMPLE_RATE
  if (raw == null || raw.trim() === '') {return 0}
  const n = Number.parseFloat(raw)
  if (!Number.isFinite(n) || n <= 0) {return 0}
  if (n >= 1) {return 1}
  return n
}

const LARGE_RESPONSE_BYTES = 2_000_000

function auditSingleResultBody(body: { kind: string; singleResult?: { data?: unknown; errors?: readonly unknown[] } }): void {
  if (body.kind !== 'single' || !body.singleResult) {return}

  const { data, errors } = body.singleResult
  if (errors?.length) {return}

  if (data !== null && data !== undefined && typeof data !== 'object') {
    getLogger().error('GraphQL response audit: data is not object/null despite no errors', {
      typeofData: typeof data,
    })
    return
  }

  try {
    const bytes = Buffer.byteLength(JSON.stringify(data), 'utf8')
    if (bytes > LARGE_RESPONSE_BYTES) {
      getLogger().warn('GraphQL response audit: large data payload', {
        bytes,
        threshold: LARGE_RESPONSE_BYTES,
      })
    }
  } catch {
    getLogger().warn('GraphQL response audit: failed to measure data size')
  }
}

export function createGraphQLResponseAuditPlugin<TContext extends BaseContext>(): ApolloServerPlugin<TContext> {
  const rate = parseSampleRate()

  return {
    async requestDidStart(requestContext: GraphQLRequestContext<TContext>) {
      const sampled = rate > 0 && Math.random() < rate
      const operationName = requestContext.request.operationName

      return {
        async willSendResponse(ctx) {
          if (!sampled) {return}

          const { response } = ctx
          if (!response.body) {return}

          if (response.body.kind === 'single') {
            auditSingleResultBody(response.body)
          } else {
            getLogger().debug('GraphQL response audit: incremental/streaming body (skipped deep check)', {
              operationName,
              kind: response.body.kind,
            })
          }
        },
      }
    },
  }
}
