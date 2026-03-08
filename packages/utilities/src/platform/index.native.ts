/**
 * Note, this file has one counterpart:
 *
 *   - index.web.ts
 *
 * Be sure to keep it in sync! They should export the exact same set of constants
 * to avoid type mis-matches.
 */

import { Platform } from 'react-native'

// Platform
export const isAndroid: boolean = Platform.OS === 'android'
export const isIOS: boolean = Platform.OS === 'ios'

export const isWeb: boolean = false
export const isMobileWeb: boolean = false

export const isWebIOS: boolean = false
export const isWebAndroid: boolean = false

// Capability
export const isTouchable: boolean = true
export const isHoverable: boolean = false

// Browser
export const isChrome: boolean = false
export const isSafari: boolean = false
export const isMobileWebSafari: boolean = false
export const isMobileWebAndroid: boolean = false

// App
export const isExtension: boolean = false
export const isMobileApp: boolean = true
export const isInterface: boolean = false
export const isInterfaceDesktop: boolean = false
