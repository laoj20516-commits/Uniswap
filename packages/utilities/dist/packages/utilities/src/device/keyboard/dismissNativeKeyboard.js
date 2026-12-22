import { PlatformSplitStubError } from 'utilities/src/errors';
/** Dismisses the keyboard on the mobile app. No-ops on other platforms. */
export function dismissNativeKeyboard() {
    throw new PlatformSplitStubError('dismissNativeKeyboard');
}
/**
 * Dismisses the keyboard on the mobile app and calls the callback after dismiss/timeout.
 * Returns a cancel function (native/web). Stub throws if resolved without a platform file.
 */
export function closeKeyboardBeforeCallback(_callback) {
    throw new PlatformSplitStubError('closeKeyboardBeforeCallback');
}
//# sourceMappingURL=dismissNativeKeyboard.js.map