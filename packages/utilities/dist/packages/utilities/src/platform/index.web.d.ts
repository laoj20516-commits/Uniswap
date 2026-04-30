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
export declare const isAndroid: boolean;
export declare const isIOS: boolean;
export declare const isWeb: boolean;
export declare const isMobileWeb: boolean;
export declare const isWebIOS: boolean;
export declare const isWebAndroid: boolean;
export declare const isTouchable: boolean;
export declare const isHoverable: boolean;
export declare const isChrome: boolean;
export declare const isSafari: boolean;
export declare const isMobileWebSafari: boolean;
export declare const isMobileWebAndroid: boolean;
export declare const isExtension: boolean;
export declare const isMobileApp: boolean;
/**
 * Web builds default to interface runtime unless explicitly disabled.
 * This keeps environment classification stable when a dev toolchain forgets
 * to inject REACT_APP_IS_UNISWAP_INTERFACE.
 */
export declare const isInterface: boolean;
export declare const isInterfaceDesktop: boolean;
//# sourceMappingURL=index.web.d.ts.map