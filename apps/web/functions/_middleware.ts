// Adds global types for functions/
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../../index.d.ts" />

import {
  isGraphqlWebSocketUpgrade,
  proxyRequestToBackend,
  proxyWebSocketToBackend,
  shouldProxyPathnameToBackend,
} from './utils/proxyToBackend'

/**
 * Local Pages dev + static E2E: forward same-origin API traffic to the Node backend,
 * matching production (browser → Pages origin → API) without CRA `setupProxy`.
 */
export const onRequest: PagesFunction = async (context) => {
  const env = context.env as Record<string, unknown>
  const pathname = new URL(context.request.url).pathname

  if (isGraphqlWebSocketUpgrade(context.request, env)) {
    try {
      return await proxyWebSocketToBackend(context.request, env)
    } catch (error) {
      return new Response(
        error instanceof Error ? error.message : String(error),
        { status: 502, statusText: 'Bad Gateway' },
      )
    }
  }

  if (shouldProxyPathnameToBackend(pathname)) {
    try {
      return await proxyRequestToBackend(context.request, env)
    } catch (error) {
      return new Response(
        error instanceof Error ? error.message : String(error),
        { status: 502, statusText: 'Bad Gateway' },
      )
    }
  }
  return context.next()
}
