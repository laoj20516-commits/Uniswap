import { isInvalidExplorePoolMetaPath } from 'shared-cloud/metaPathValidation'
import { emitCfMetaE2e } from '../../utils/emitPagesFunctionsE2e'
import getPool from '../../utils/getPool'
import { transformResponse } from '../../utils/transformResponse'

export const onRequest: PagesFunction = async ({ params, request, next, env }) => {
  const startedAt = Date.now()
  const response = next()
  try {
    const { index } = params
    const networkName = index[0]?.toString()
    const poolAddress = index[1]?.toString()
    if (!poolAddress || !networkName || isInvalidExplorePoolMetaPath(networkName, poolAddress)) {
      await emitCfMetaE2e({
        request,
        env: env as Record<string, unknown>,
        kind: 'pool',
        chain: networkName,
        address: poolAddress,
        hasMetaData: false,
        latencyMs: Date.now() - startedAt,
        skipped: true,
      })
      return response
    }
    let hasMetaData = false
    const out = await transformResponse(request, await response, async () => {
      const data = await getPool(networkName, poolAddress, request.url)
      hasMetaData = Boolean(data)
      return data
    })
    await emitCfMetaE2e({
      request,
      env: env as Record<string, unknown>,
      kind: 'pool',
      chain: networkName,
      address: poolAddress,
      hasMetaData,
      latencyMs: Date.now() - startedAt,
    })
    return out
  } catch (e) {
    await emitCfMetaE2e({
      request,
      env: env as Record<string, unknown>,
      kind: 'pool',
      hasMetaData: false,
      latencyMs: Date.now() - startedAt,
      failed: true,
      errorMessage: e instanceof Error ? e.message : String(e),
    })
    return response
  }
}
