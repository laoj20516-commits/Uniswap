import {
  getBackendMetaApiOrigin,
  getDataFromBackend,
} from '../../utils/getDataFromBackend'
import getPool from 'utils/getPool'
import { transformResponse } from '../../utils/transformResponse'

export const onRequest: PagesFunction = async ({ params, request, next, env }) => {
  const response = next()
  try {
    const { index } = params
    const networkName = index[0]?.toString()
    const poolAddress = index[1]?.toString()
    if (!poolAddress) {
      return transformResponse(request, await response, undefined)
    }
    const backendOrigin = getBackendMetaApiOrigin(env as Record<string, unknown>)
    const getData = backendOrigin
      ? () => getDataFromBackend(request.url, backendOrigin)
      : () => getPool(networkName, poolAddress, request.url, env)
    return transformResponse(request, await response, getData)
  } catch (e) {
    return response
  }
}
