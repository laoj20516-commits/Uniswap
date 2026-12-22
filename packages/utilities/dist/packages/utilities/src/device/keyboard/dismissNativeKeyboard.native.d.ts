export declare function dismissNativeKeyboard(): void;
/**
 * Dismisses the keyboard (when visible), then runs `callback` once it is gone or after timeout.
 * Returns a cancel function that clears the polling interval without invoking `callback`
 * (call on unmount / superseded navigation so timers do not outlive the host).
 */
export declare function closeKeyboardBeforeCallback(callback: () => void): () => void;
//# sourceMappingURL=dismissNativeKeyboard.native.d.ts.map