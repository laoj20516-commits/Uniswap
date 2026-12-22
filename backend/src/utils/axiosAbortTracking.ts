/**
 * Track default `axios` requests and abort on SOR route timeout / process shutdown.
 *
 * SOR `URISubgraphProvider` races `axios.get` against a timer but does not cancel HTTP;
 * orphaned requests hold keep-alive sockets and block graceful / Jest worker exit.
 *
 * Used by production `shutdownAlphaRouterBackgroundWork` and Jest worker teardown.
 */
import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'

type AxiosConfigWithAbort = InternalAxiosRequestConfig & {
  __axiosAbortController?: AbortController
}

const inFlightAbortControllers = new Set<AbortController>()
let installed = false
let requestInterceptorId: number | undefined
let responseInterceptorId: number | undefined

function untrackConfig(config: InternalAxiosRequestConfig | undefined): void {
  if (!config) {
    return
  }
  const controller = (config as AxiosConfigWithAbort).__axiosAbortController
  if (controller) {
    inFlightAbortControllers.delete(controller)
  }
}

/** Idempotent: attach AbortSignal to axios requests that do not already have one. */
export function installAxiosAbortTracking(): void {
  if (installed) {
    return
  }
  installed = true

  requestInterceptorId = axios.interceptors.request.use((config: InternalAxiosRequestConfig) => {
    if (config.signal != null) {
      return config
    }
    const controller = new AbortController()
    const cfg = config as AxiosConfigWithAbort
    cfg.signal = controller.signal
    cfg.__axiosAbortController = controller
    inFlightAbortControllers.add(controller)
    return cfg
  })

  responseInterceptorId = axios.interceptors.response.use(
    (response) => {
      untrackConfig(response.config)
      return response
    },
    (error: AxiosError) => {
      untrackConfig(error.config)
      return Promise.reject(error)
    },
  )
}

/** Count of axios requests still tracked (diagnostics / tests). */
export function getAxiosInFlightCount(): number {
  return inFlightAbortControllers.size
}

/** Abort pending tracked axios requests and yield one tick so adapters can release sockets. */
export async function abortTrackedAxiosRequests(): Promise<void> {
  if (inFlightAbortControllers.size === 0) {
    return
  }
  for (const controller of inFlightAbortControllers) {
    controller.abort()
  }
  inFlightAbortControllers.clear()
  await new Promise<void>((resolve) => {
    setImmediate(resolve)
  })
}

/**
 * Eject interceptors and clear state (Jest worker teardown / reinstall).
 * Safe to call when tracking was never installed.
 */
export function resetAxiosAbortTracking(): void {
  inFlightAbortControllers.clear()
  if (!installed) {
    return
  }
  if (requestInterceptorId != null) {
    axios.interceptors.request.eject(requestInterceptorId)
    requestInterceptorId = undefined
  }
  if (responseInterceptorId != null) {
    axios.interceptors.response.eject(responseInterceptorId)
    responseInterceptorId = undefined
  }
  installed = false
}
