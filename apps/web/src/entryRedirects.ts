/**
 * Runs before `sideEffects` / heavy bundles so SPA client navigations hit legacy redirects early.
 * Full-page bookmark visits are handled earlier by `public/legacy-path-redirect.js` in index.html.
 */
import { applySyncLegacyPathRedirects } from 'pages/syncLegacyPathRedirects'

applySyncLegacyPathRedirects()
