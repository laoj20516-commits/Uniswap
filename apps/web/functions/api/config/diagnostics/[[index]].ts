import { exportConfigDiagnostics, revalidateConfig } from './configDiagnostics'

export const onRequest: PagesFunction = async ({ request }) => {
  try {
    const url = new URL(request.url)

    // 安全控制：仅在开发环境或内部网络访问
    const isDev = process.env.NODE_ENV === 'development'
    const isInternal = request.headers.get('x-internal') === 'true'
    const isHealthCheck = url.pathname.includes('/_config/diagnostics')

    // 生产环境需要内部标识
    if (!isDev && !isInternal && !isHealthCheck) {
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
      environment: process.env.NODE_ENV || 'development',
      diagnostics,
      ...(revalidationResult && { revalidation: revalidationResult }),
    }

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
