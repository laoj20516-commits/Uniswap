/** Dismisses the keyboard on the mobile app. No-ops on other platforms. */
export declare function dismissNativeKeyboard(): void;
/**
 * Dismisses the keyboard on the mobile app and calls the callback after dismiss/timeout.
 * Returns a cancel function (native/web). Stub throws if resolved without a platform file.
 */
export declare function closeKeyboardBeforeCallback(_callback: () => void): () => void;
//# sourceMappingURL=dismissNativeKeyboard.d.ts.map