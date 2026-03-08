// Re-export unified environment functions from utilities package
// All environment configuration is centralized in packages/utilities/src/environment/env.ts
//
// isBrowserRouterEnabled() automatically detects the deployment environment:
// - Uses Browser Router for server-based deployments (own server, Netlify, Vercel, etc.)
// - Falls back to Hash Router for static hosting (IPFS, GitHub Pages, S3, etc.)
// - Can be overridden via REACT_APP_USE_HASH_ROUTER or REACT_APP_USE_BROWSER_ROUTER env vars
export { isBrowserRouterEnabled, isRemoteReportingEnabled } from 'utilities/src/environment/env'
