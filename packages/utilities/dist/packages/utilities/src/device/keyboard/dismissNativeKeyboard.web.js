import noop from 'utilities/src/react/noop';
// To allow usage of `dismissNativeKeyboard` in shared code without repeated conditional logic everywhere it is used, we noop rather than err in this web implementation.
// On mobile web, the keyboard is dismissed by the browser itself, so implementation isn't necessary.
export const dismissNativeKeyboard = noop;
/** Web: keyboard is browser-managed; invoke immediately and return a no-op cancel. */
export function closeKeyboardBeforeCallback(callback) {
    callback();
    return noop;
}
//# sourceMappingURL=dismissNativeKeyboard.web.js.map