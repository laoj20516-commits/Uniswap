import { exportConfigDiagnostics, revalidateConfig } from './configDiagnostics'
import { emitCfConfigDiagnosticsE2e } from '../../../utils/emitPagesFunctionsE2e'
import { isNodeDevelopmentOrTestRuntime } from 'utilities/src/environment'

export const onRequest: PagesFunction = async ({ request, env }) => {
  const startedAt = Date.now()
  try {
    const url = new URL(request.url)

    // 安全控制：仅在开发环境或内部网络访问
    const isInternal = request.headers.get('x-internal') === 'true'
    const isHealthCheck = url.pathname.includes('/_config/diagnostics')

    // 生产环境需要内部标识
    if (!isNodeDevelopmentOrTestRuntime() && !isInternal && !isHealthCheck) {
      await emitCfConfigDiagnosticsE2e({
        request,
        env: env as Record<string, unknown>,
        statusCode: 403,
        latencyMs: Date.now() - startedAt,
        errorMessage: 'Forbidden',
      })
      return new Response('Forbidden', { status: 403 })
    }

    // 获取基础配置诊断
    const diagnostics = exportConfigDiagnostics()

    // 如果是二次校验请求，执行重新验证
    const shouldRevalidate = url.searchParams.get('revalidate') === 'true'
    let revalidationResult = null

    if (shouldRevalidate) {
      revalidationResult = await revalidateConfig({ origin: url.origin })
    }

    const response = {
      version: '1.0',
      generatedAt: new Date().toISOString(),
      environment: isNodeDevelopmentOrTestRuntime() ? 'development' : 'production',
      diagnostics,
      ...(revalidationResult && { revalidation: revalidationResult }),
    }

    await emitCfConfigDiagnosticsE2e({
      request,
      env: env as Record<string, unknown>,
      statusCode: 200,
      latencyMs: Date.now() - startedAt,
    })

    return new Response(JSON.stringify(response, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Internal',
      },
    })
  } catch (error: any) {
    // eslint-disable-next-line no-console
    console.error('[Config Diagnostics] Error:', error)
    await emitCfConfigDiagnosticsE2e({
      request,
      env: env as Record<string, unknown>,
      statusCode: 500,
      latencyMs: Date.now() - startedAt,
      errorMessage: error?.message || 'Unknown error occurred',
    })

    return new Response(
      JSON.stringify({
        error: 'Internal Server Error',
        message: error.message || 'Unknown error occurred',
        timestamp: new Date().toISOString(),
      }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
        },
      },
    )
  }
}
