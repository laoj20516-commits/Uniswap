'use strict'

/**
 * RN's `Libraries/Blob/URL` is deliberately partial — `URLSearchParams.get` throws "not implemented" — and
 * `Libraries/Core/setUpXHR` installs it over whatever `URL` already exists via `polyfillGlobal`.
 *
 * The app fixes this by installing `react-native-url-polyfill` in `src/polyfills` *after* `InitializeCore`.
 * Jest cannot rely on that order: Yarn materializes two `react-native` peer variants (the app's copy plus a
 * hoisted one used by `packages/*`), only one of which gets RN's jest mocks, so the other still runs
 * `setUpXHR` — whenever a suite's module graph first touches it, i.e. after any setup file. Mapping the
 * module makes every variant register the WHATWG classes the app ships, so the globals match a real build
 * no matter who registers them first.
 *
 * `setUpXHR` is the only consumer of this module in react-native.
 */
const { URL, URLSearchParams } = require('react-native-url-polyfill')

module.exports = { URL, URLSearchParams }
