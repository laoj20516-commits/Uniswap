/**
 * Note, this file has one counterpart:
 *
 *   - index.native.ts
 *
 * Be sure to keep it in sync! They should export the exact same set of constants
 * to avoid type mis-matches.
 *
 * This file also runs in the extension's service worker, where document/navigator
 * may be unavailable. We must check typeof document / typeof navigator (and
 * typeof window where used) before accessing them.
 */

// Platform
export const isAndroid: boolean = false
export const isIOS: boolean = false
// see: https://stackoverflow.com/a/14301832

export const isWeb: boolean = true
export const isMobileWeb: boolean =
  // https://stackoverflow.com/a/29509267
  typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android|Mobi/i.test(navigator.userAgent)

// Operating System
// via https://stackoverflow.com/questions/9038625/detect-if-device-is-ios
export const isWebIOS: boolean =
  typeof document !== 'undefined' &&
  typeof navigator !== 'undefined' &&
  (['iPad Simulator', 'iPhone Simulator', 'iPod Simulator', 'iPad', 'iPhone'].includes(
    navigator.platform,
  ) ||
    // iPad on iOS 13 detection
    (navigator.userAgent.includes('Mac') && 'ontouchend' in document))

// via https://stackoverflow.com/questions/6031412/detect-android-phone-via-javascript-jquery
export const isWebAndroid: boolean =
  typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().includes('android')

// Capability (guard window/navigator for extension service worker)
export const isTouchable: boolean =
  typeof window !== 'undefined' &&
  typeof navigator !== 'undefined' &&
  ('ontouchstart' in window || navigator.maxTouchPoints > 0)
export const isHoverable: boolean = isWeb && !isMobileWeb

// Browser
export const isChrome: boolean =
  typeof navigator !== 'undefined' && /Chrome/.test(navigator.userAgent || '')
export const isSafari: boolean =
  typeof navigator !== 'undefined' && /Safari/.test(navigator.userAgent || '')
export const isMobileWebSafari: boolean = isTouchable && isSafari
export const isMobileWebAndroid: boolean = isTouchable && isWebAndroid

// App
export const isExtension: boolean = process.env.IS_UNISWAP_EXTENSION === 'true'
export const isMobileApp: boolean = false
const explicitInterfaceFlag = process.env.REACT_APP_IS_UNISWAP_INTERFACE
/**
 * Web builds default to interface runtime unless explicitly disabled.
 * This keeps environment classification stable when a dev toolchain forgets
 * to inject REACT_APP_IS_UNISWAP_INTERFACE.
 */
export const isInterface: boolean =
  !isExtension && (explicitInterfaceFlag ? explicitInterfaceFlag === 'true' : true)
export const isInterfaceDesktop: boolean = isInterface && !isMobileWeb
