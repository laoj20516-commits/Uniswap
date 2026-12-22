/* eslint-env node */
/**
 * `react-native-reanimated`'s `setUpTests()` registers matchers such as `toHaveAnimatedStyle`, but the
 * app-level calls live in `setupFiles`, which run before Jest installs `expect`. Re-run it here (in
 * `setupFilesAfterEnv`) so the matchers exist. Resolves through the reanimated `moduleNameMapper` shim.
 */
'use strict'

require('react-native-reanimated').setUpTests()
