import { PlatformSplitStubError } from 'utilities/src/errors'

declare const __RUNTIME_REACT_APP_ENV__: Record<string, string> | undefined

// Ugly hack to get around the fact that _playwright_ doesn't have a window object
// during setup so we need to early return
function checkWindowForPlaywright(): boolean {
  return typeof window === 'undefined'
}

export function isTestEnv(): boolean {
  if (checkWindowForPlaywright()) {
    return false
  }

  throw new PlatformSplitStubError('isTestEnv')
}

export function isPlaywrightEnv(): boolean {
  if (checkWindowForPlaywright()) {
    return true
  }

  throw new PlatformSplitStubError('isPlaywrightEnv')
}

export function isDevEnv(): boolean {
  if (checkWindowForPlaywright()) {
    return false
  }

  throw new PlatformSplitStubError('isDevEnv')
}

export function isBetaEnv(): boolean {
  if (checkWindowForPlaywright()) {
    return false
  }

  throw new PlatformSplitStubError('isBetaEnv')
}

export function isProdEnv(): boolean {
  throw new PlatformSplitStubError('isProdEnv')
}

export function isRNDev(): boolean {
  if (checkWindowForPlaywright()) {
    return false
  }

  // Ugly hack to get around the fact that cypress accesses this function during setup
  // and doesn't know it's actually a web function it just throws the PlatformSplitStubError
  // so we need to early return false here
  if (window.Cypress) {
    return false
  }

  throw new PlatformSplitStubError('isRNDev')
}

/**
 * Check if Browser Router is enabled
 *
 * Platform-specific implementations:
 * - Web Interface: Auto-detects static hosting (IPFS, GitHub Pages) vs server-based deployments
 *   - Environment variable overrides (REACT_APP_USE_HASH_ROUTER, REACT_APP_USE_BROWSER_ROUTER)
 *   - Automatic detection of IPFS gateways, GitHub Pages, etc.
 *   - Defaults to Browser Router for server-based deployments
 * - Extension: Always returns false (fixed Hash Router, no auto-detection needed)
 *   - Extension apps directly use createHashRouter() and typically don't call this function
 *   - Returns false for consistency if ever called
 * - Native: Always returns false (not applicable, uses React Navigation)
 */
export function isBrowserRouterEnabled(): boolean {
  if (checkWindowForPlaywright()) {
    return false
  }

  throw new PlatformSplitStubError('isBrowserRouterEnabled')
}

/**
 * Check if remote reporting/analytics is enabled
 * Uses unified configuration for consistent behavior across all environments
 */
export function isRemoteReportingEnabled(): boolean {
  if (checkWindowForPlaywright()) {
    return false
  }

  throw new PlatformSplitStubError('isRemoteReportingEnabled')
}

/**
 * Read a `REACT_APP_*` value at runtime. Uses dynamic `process.env[key]` so callers stay compatible with
 * Babel `transform-inline-environment-variables` (static `process.env.REACT_APP_FOO` is frozen at compile time in some bundles).
 */
export function readReactAppEnvVar(key: string): string | undefined {
  // Storybook injects this constant at compile time; available before module side effects run.
  if (typeof __RUNTIME_REACT_APP_ENV__ !== 'undefined' && key in __RUNTIME_REACT_APP_ENV__) {
    return __RUNTIME_REACT_APP_ENV__[key]
  }

  if (typeof process === 'undefined' || !process.env) {
    return undefined
  }

  return (process.env as Record<string, string | undefined>)[key]
}
