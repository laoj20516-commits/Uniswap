/**
 * Jest stub for `utilities/src/platform` (same exports as `index.native.ts`).
 *
 * Even with `react-native/jest/setup`, some static import paths (workspace → `utilities` → native
 * `Platform`) can still hit the real `NativeModules` bridge during `jest-setup` load order.
 * Mapping `utilities/src/platform` here avoids that entirely for mobile tests.
 */
export const isAndroid = false
export const isIOS = true

export const isWeb = false
export const isMobileWeb = false

export const isWebIOS = false
export const isWebAndroid = false

export const isTouchable = true
export const isHoverable = false

export const isChrome = false
export const isSafari = false
export const isMobileWebSafari = false
export const isMobileWebAndroid = false

export const isExtension = false
export const isMobileApp = true
export const isInterface = false
export const isInterfaceDesktop = false
