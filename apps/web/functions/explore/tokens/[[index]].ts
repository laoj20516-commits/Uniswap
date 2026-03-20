import {
  getBackendMetaApiOrigin,
  getDataFromBackend,
} from '../../utils/getDataFromBackend'
import getToken from '../../utils/getToken'
import { transformResponse } from '../../utils/transformResponse'

export const onRequest: PagesFunction = async ({ params, request, next, env }) => {
  const response = next()
  try {
    const { index } = params
    const networkName = index[0]?.toString()
    const tokenAddress = index[1]?.toString()
    if (!tokenAddress) {
      return transformResponse(request, await response, undefined)
    }
    const backendOrigin = getBackendMetaApiOrigin(env as Record<string, unknown>)
    const getData = backendOrigin
      ? () => getDataFromBackend(request.url, backendOrigin)
      : () => getToken(networkName, tokenAddress, request.url, env)
    return transformResponse(request, await response, getData)
  } catch (e) {
    return response
  }
}
