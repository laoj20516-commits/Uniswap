import noop from 'utilities/src/react/noop';
export declare const dismissNativeKeyboard: typeof noop;
/** Web: keyboard is browser-managed; invoke immediately and return a no-op cancel. */
export declare function closeKeyboardBeforeCallback(callback: () => void): () => void;
//# sourceMappingURL=dismissNativeKeyboard.web.d.ts.map