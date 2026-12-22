import { namehash } from '@ethersproject/hash'
import ms from 'ms'
import { Address } from 'viem'
import {
  CONVERSION_LEADS_EXTERNAL_COOKIE_DOMAIN,
  CONVERSION_LEADS_EXTERNAL_COOKIE_NAME,
  DEV_CONVERSION_PROXY_API_BASE_URL,
  PROD_CONVERSION_PROXY_API_BASE_URL,
  STAGING_CONVERSION_PROXY_API_BASE_URL,
} from 'uniswap/src/data/rest/conversionTracking/constants'
import { PlatformIdType } from 'uniswap/src/data/rest/conversionTracking/types'
import { config } from 'uniswap/src/config'
import { getConnectRpcBaseUrl } from 'uniswap/src/data/rest/base'
import { isBetaEnv, isDevEnv } from 'utilities/src/environment/env'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

const JITTER_MIN_MS = ms('10d')
const JITTER_MAX_MS = ms('14d')

const getJitter = (): number => {
  const min = Math.ceil(JITTER_MIN_MS)
  const max = Math.floor(JITTER_MAX_MS)

  return Math.floor(Math.random() * (max - min + 1)) + min
}

export const addJitter = (date: Date): Date => {
  return new Date(date.valueOf() + getJitter())
}

export const hashAddress = (address: Address): string => namehash(address)

export const getExternalConversionLeadsCookie = (): { key: PlatformIdType; value: string } | void => {
  // Note: External cookie will be set from other uniswap subdomains (e.g. wallet.uniswap.org)
  const cookieValue = document.cookie
    .split('; ')
    .find((cookie) => cookie.startsWith(CONVERSION_LEADS_EXTERNAL_COOKIE_NAME))
    ?.split('=')?.[1]

  let parsedCookie
  try {
    parsedCookie = cookieValue ? JSON.parse(cookieValue) : null
  } catch {
    parsedCookie = null
  }

  let result
  if (parsedCookie) {
    const key = Object.keys(parsedCookie)?.[0]
    if (key) {
      result = {
        key: key as PlatformIdType,
        value: parsedCookie[key],
      }
    }

    // Delete the cookie
    document.cookie = `${CONVERSION_LEADS_EXTERNAL_COOKIE_NAME}=; Path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; domain=${CONVERSION_LEADS_EXTERNAL_COOKIE_DOMAIN}`
  }

  return result
}

/** ConversionProxy ConnectRPC base: explicit env, else same /v2 as Connect on localhost or apiBaseUrlV2Override, else Lambda hosts. */
export const getConversionProxyApiBaseUrl = (): string => {
  // Use readReactAppEnvVar: Storybook `__RUNTIME_REACT_APP_ENV__` + safe when global `process` is absent.
  const explicit = (readReactAppEnvVar('REACT_APP_CONVERSION_PROXY_URL') ?? '').trim()
  if (explicit) {
    return explicit.replace(/\/$/, '')
  }

  const useConnectV2Base =
    !!config.apiBaseUrlV2Override ||
    (typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))

  if (useConnectV2Base) {
    return getConnectRpcBaseUrl()
  }
  if (isBetaEnv()) {
    return STAGING_CONVERSION_PROXY_API_BASE_URL
  }
  if (isDevEnv()) {
    return DEV_CONVERSION_PROXY_API_BASE_URL
  }
  return PROD_CONVERSION_PROXY_API_BASE_URL
}
