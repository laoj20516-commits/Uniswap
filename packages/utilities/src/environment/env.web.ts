import { TRUSTED_CHROME_EXTENSION_IDS } from 'utilities/src/environment/extensionId'
import { getLogger } from 'utilities/src/logger/logger'
import { isExtension, isInterface, isMobileApp } from 'utilities/src/platform'

declare const __RUNTIME_REACT_APP_ENV__: Record<string, string> | undefined

function isWebInterfaceRuntime(): boolean {
  // Web runtime should behave like interface unless we are explicitly inside extension.
  // This avoids hard failures when build pipelines miss REACT_APP_IS_UNISWAP_INTERFACE injection.
  return !isExtension && !isMobileApp
}

/**
 * Inputs for {@link isUnitTestEnvFrom}. Exported so Jest can assert Playwright vs unit-test
 * classification without mutating `JEST_WORKER_ID` inside the runner.
 */
export type UnitTestEnvInputs = {
  jestWorkerId?: string
  nodeEnv?: string
  isCypress?: boolean
}

export function isUnitTestEnvFrom(inputs: UnitTestEnvInputs): boolean {
  return !!inputs.jestWorkerId || inputs.nodeEnv === 'test' || !!inputs.isCypress
}

function readUnitTestEnvInputs(): UnitTestEnvInputs {
  return {
    jestWorkerId: process.env.JEST_WORKER_ID,
    nodeEnv: process.env.NODE_ENV,
    isCypress: typeof window !== 'undefined' && 'Cypress' in window,
  }
}

/**
 * In-process unit/component runners (Jest, Cypress) where Apollo cache redirects and provider
 * shortcuts would break mock isolation. Playwright E2E is **not** a unit-test env — it loads
 * the production app bundle and must match production GraphQL cache behavior.
 */
export function isUnitTestEnv(): boolean {
  return isUnitTestEnvFrom(readUnitTestEnvInputs())
}

/**
 * Any automated test harness (unit tests + Playwright E2E). Use for telemetry off, permit
 * flow off, wagmi harness, etc. For production-parity Apollo cache, use `!isUnitTestEnv()`.
 */
export function isTestEnv(): boolean {
  return isUnitTestEnv() || isPlaywrightEnv()
}

export function isPlaywrightEnv(): boolean {
  if (typeof window !== 'undefined' && typeof window.__playwright__binding__ !== 'undefined') {
    return true
  }
  // Playwright webServer (`start-frontend-e2e.mjs`) sets REACT_APP_PLAYWRIGHT_E2E=1 so wagmi mock
  // connector registration at module load does not depend on init-script timing vs bundle eval.
  return (
    readReactAppEnvVar('REACT_APP_PLAYWRIGHT_E2E') === '1' ||
    process.env.REACT_APP_PLAYWRIGHT_E2E === '1'
  )
}

export function isDevEnv(): boolean {
  if (isInterface || isWebInterfaceRuntime()) {
    return process.env.NODE_ENV === 'development'
  } else if (isExtension) {
    if (!chrome.runtime) {
      // eslint-disable-next-line no-console
      console.warn(
        'Avoid using `isDevEnv()` inside the injected script. Use `__DEV__` instead. ' +
          '`chrome.runtime` is only available when the injected script is running inside a trusted site (' +
          (process.env.REACT_APP_DOMAIN || 'app.uniswap.org') +
          '). ' +
          'This helper only works reliably when running the app locally but not when publishing the Dev build.',
      )
      return __DEV__
    }

    return (
      __DEV__ ||
      chrome.runtime.id === TRUSTED_CHROME_EXTENSION_IDS.dev ||
      chrome.runtime.id === TRUSTED_CHROME_EXTENSION_IDS.local
    )
  } else if (isTestEnv()) {
    return false
  } else {
    throw createAndLogError('isDevEnv')
  }
}

export function isBetaEnv(): boolean {
  if (isInterface || isWebInterfaceRuntime()) {
    // This is set in vercel builds for all pre-production envs, including `web/staging` and all other branches.
    return Boolean(process.env.REACT_APP_STAGING)
  } else if (isExtension) {
    if (!chrome.runtime) {
      // eslint-disable-next-line no-console
      console.warn(
        'Avoid using `isBetaEnv()` inside the injected script. ' +
          '`chrome.runtime` is only available when the injected script is running inside a trusted site (`app.uniswap.org`). ' +
          'This helper always returns `false` when running inside the injected script on other websites.',
      )
      return false
    }

    return chrome.runtime.id === TRUSTED_CHROME_EXTENSION_IDS.beta
  } else if (isTestEnv()) {
    return false
  } else {
    throw createAndLogError('isBetaEnv')
  }
}

export function isProdEnv(): boolean {
  if (isInterface || isWebInterfaceRuntime()) {
    return process.env.NODE_ENV === 'production' && !isBetaEnv()
  } else if (isExtension) {
    if (!chrome.runtime) {
      // eslint-disable-next-line no-console
      console.warn(
        'Avoid using `isProdEnv()` inside the injected script. ' +
          '`chrome.runtime` is only available when the injected script is running inside a trusted site (`app.uniswap.org`). ' +
          'This helper always returns `true` when running inside the injected script on other websites.',
      )
      return true
    }

    return chrome.runtime.id === TRUSTED_CHROME_EXTENSION_IDS.prod
  } else if (isTestEnv()) {
    return false
  } else {
    throw createAndLogError('isProdEnv')
  }
}

function createAndLogError(funcName: string): Error {
  const e = new Error('Unsupported app environment that failed all checks')
  getLogger().error(e, {
    tags: {
      file: 'utilities/src/environment/env.web.ts',
      function: funcName,
    },
  })
  return e
}

export function isRNDev(): boolean {
  return false
}

/**
 * Check if Browser Router is enabled
 * Automatically detects the deployment environment and adapts accordingly:
 * - Extension: Always uses Hash Router (fixed, no detection needed)
 * - Web Interface: Auto-detects static hosting (IPFS, GitHub Pages) vs server-based deployments
 *
 * Detection logic:
 * 1. Extension: Always returns false (uses Hash Router)
 * 2. Environment variable override (REACT_APP_USE_HASH_ROUTER, REACT_APP_USE_BROWSER_ROUTER)
 * 3. Detect static hosting environments (IPFS gateway, GitHub Pages, etc.)
 * 4. Default to Browser Router if server appears to support it
 */
export function isBrowserRouterEnabled(): boolean {
  // 1. Extension always uses Hash Router (no server configuration, no auto-detection needed)
  // Extension apps directly use createHashRouter() and don't call this function,
  // but we return false here for consistency and in case it's ever called
  if (isExtension) {
    return false
  }

  // 2. Environment variable override (explicit control for Web Interface)
  if (process.env.REACT_APP_USE_HASH_ROUTER === 'true') {
    return false
  }
  if (process.env.REACT_APP_USE_BROWSER_ROUTER === 'true') {
    return true
  }

  // 3. Detect static hosting environments that require Hash Router
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname
    const pathname = window.location.pathname

    // IPFS gateway detection
    // IPFS gateways typically have patterns like:
    // - *.ipfs.dweb.link
    // - *.ipfs.io
    // - *.ipfs.infura.io
    // - pathname contains /ipfs/ or /ipns/
    if (
      hostname.includes('.ipfs.') ||
      hostname.includes('.ipns.') ||
      pathname.includes('/ipfs/') ||
      pathname.includes('/ipns/')
    ) {
      return false // Use Hash Router for IPFS
    }

    // GitHub Pages detection (github.io)
    if (hostname.includes('github.io')) {
      return false // Use Hash Router for GitHub Pages
    }

    // Detect if we're in a static file context (no server-side routing support)
    // This is a heuristic: if we're accessing via file:// protocol or certain patterns
    if (window.location.protocol === 'file:') {
      return false // Use Hash Router for file:// protocol
    }
  }

  // 4. Default to Browser Router (assumes server supports SPA routing)
  // This works for:
  // - Own server with Express/Nginx SPA configuration
  // - Netlify (auto-configures SPA routing)
  // - Vercel (auto-configures SPA routing)
  // - Cloudflare Pages (with SPA redirect configuration)
  return true
}

/**
 * Check if remote reporting/analytics is enabled
 * Uses unified configuration for consistent behavior across all environments (dev, beta, prod)
 * Also requires REACT_APP_ANALYTICS_ENABLED environment variable to be set to 'true'
 */
export function isRemoteReportingEnabled(): boolean {
  return process.env.REACT_APP_ANALYTICS_ENABLED === 'true'
}

/**
 * Read a `REACT_APP_*` value at runtime. Uses dynamic `process.env[key]` so callers stay compatible with
 * Babel `transform-inline-environment-variables` (static `process.env.REACT_APP_FOO` is frozen at compile time in some bundles).
 *
 * CRA/webpack `DefinePlugin` replaces the MemberExpression `process.env` with an object literal.
 * Do **not** gate on `typeof process === 'undefined'` before reading `process.env[key]` — that
 * short-circuits and skips the replaced object, so every `REACT_APP_*` read returns `undefined`
 * in the browser (Limit `/api/quote`, gateway DNS, Playwright flags, etc.).
 */
export function readReactAppEnvVar(key: string): string | undefined {
  // Storybook injects this constant at compile time for web preview bundles.
  if (typeof __RUNTIME_REACT_APP_ENV__ !== 'undefined' && key in __RUNTIME_REACT_APP_ENV__) {
    return __RUNTIME_REACT_APP_ENV__[key]
  }

  try {
    const value = (process.env as Record<string, string | undefined>)[key]
    return typeof value === 'string' ? value : undefined
  } catch {
    // Unbound `process` in hosts without DefinePlugin / Node polyfill (e.g. bare iframe).
    return undefined
  }
}
