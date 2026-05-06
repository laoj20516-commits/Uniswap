/**
 * CurrencyRow / SearchModal 集成树可能触发的 GraphQL HTTP 操作（无 `MockedProvider`）。
 *
 * **直连真实后端（可选）**
 * - `JEST_MS_GRAPHQL_PASSTHROUGH=1`
 * - `JEST_MS_GRAPHQL_URL=http://127.0.0.1:4000/v1/graphql`（与本地 backend 一致）
 * - 默认 Jest `disableNetConnect()` 会拦截外连：请在运行该模式时暂时放开目标主机，
 *   例如在本文件所在 suite 的 `beforeAll` 调用 `nock.enableNetConnect('127.0.0.1:4000')`（若使用 nock），
 *   或使用仓库已有的路由集成环境变量策略。
 */
import { http, HttpResponse } from 'msw'
import { resolveAbsoluteGraphqlHttpUrl } from 'test-utils/msw/resolveAbsoluteGraphqlHttpUrl'

type GraphqlRequestBody = {
  operationName?: string
  query?: string
  variables?: Record<string, unknown>
}

function operationNameFromBody(body: GraphqlRequestBody): string | undefined {
  if (body.operationName) {
    return body.operationName
  }
  const m = body.query?.match(/\b(?:query|mutation|subscription)\s+(\w+)/)
  return m?.[1]
}

const emptyPortfolioShell = {
  __typename: 'Portfolio' as const,
  id: 'msw-test-portfolio',
  tokensTotalDenominatedValue: { __typename: 'Amount' as const, value: 0 },
  tokensTotalDenominatedValueChange: {
    __typename: 'AmountChange' as const,
    absolute: { __typename: 'Amount' as const, value: 0 },
    percentage: { __typename: 'Amount' as const, value: 0 },
  },
  tokenBalances: [] as const,
}

function graphqlJsonForOperation(op: string | undefined): Record<string, unknown> {
  switch (op) {
    case 'PortfolioBalances':
    case 'QuickTokenBalancesWeb':
    case 'MultiplePortfolioBalances':
      return {
        data: {
          portfolios: [emptyPortfolioShell],
        },
      }
    case 'ActivityWeb':
      return {
        data: {
          portfolios: [
            {
              __typename: 'Portfolio',
              id: 'msw-activity-portfolio',
              assetActivities: [],
            },
          ],
        },
      }
    case 'OnAssetActivity':
      return { data: { onAssetActivity: null } }
    case 'Token':
      return { data: { token: null } }
    case 'TokenProject':
    case 'TokenPrice':
    case 'FeeData':
    default:
      return { data: {} }
  }
}

async function resolveCurrencyListGraphqlPost(request: Request): Promise<Response> {
  if (process.env.JEST_MS_GRAPHQL_PASSTHROUGH === '1' && process.env.JEST_MS_GRAPHQL_URL) {
    const target = process.env.JEST_MS_GRAPHQL_URL
    const body = await request.text()
    const res = await fetch(target, {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') ?? 'application/json' },
      body,
    })
    return new HttpResponse(await res.text(), { status: res.status })
  }

  let parsed: GraphqlRequestBody
  try {
    parsed = (await request.json()) as GraphqlRequestBody
  } catch {
    return HttpResponse.json({ errors: [{ message: 'Invalid JSON body' }] }, { status: 400 })
  }

  const op = operationNameFromBody(parsed)
  return HttpResponse.json(graphqlJsonForOperation(op))
}

const jestCsrfStub = () => HttpResponse.json({ token: 'jest-csrf-stub' })

/** MSW 先于 nock 拦截 `globalThis.fetch`；补上与 {@link jestLocalhostApiNocks} 一致的 `/api/*csrf-token`，避免 `onUnhandledRequest: error`。 */
const LOCALHOST_CSRF_GET_RE = /^https?:\/\/[^/]+\/api\/(?:trading\/)?csrf-token\/?$/

export function createCurrencyListGraphqlMswHandlers() {
  const uri = resolveAbsoluteGraphqlHttpUrl()
  return [
    http.get(LOCALHOST_CSRF_GET_RE, jestCsrfStub),
    http.post(uri, ({ request }) => resolveCurrencyListGraphqlPost(request)),
  ]
}
