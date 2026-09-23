/**
 * 统一 barrel：`REACT_APP_*`、环境判定、Gateway、单元测试运行时等。
 *
 * Platform `env` must be re-exported via the package specifier `utilities/src/environment/env`
 * (not relative `./env`) so Metro/webpack/Jest share one module id for `env.web` / `env.native`
 * resolution and so `jest.mock('utilities/src/environment/env')` applies to barrel consumers
 * (e.g. `import { isTestEnv } from 'utilities/src/environment'`).
 *
 * Native-only symbols: import from `utilities/src/environment/env.native` directly.
 */
export {
  BROKEN_PIPE_GUARDS_INSTALLED,
  installBrokenPipeStreamGuards,
  isBrokenPipeError,
  type ProcessWithBrokenPipeLatch,
} from './brokenPipeGuard'
export { isBrowserDomAvailable, isSecureBrowserPage, scheduleIdleCallback } from './browserDom'
export * from './constants'
export * from 'utilities/src/environment/env'
export * from './extensionId'
export * from './gateway'
export * from './nodeProcessEnv'
export * from './reactActTestEnvironment'
export { readReactAppEnvVarRequired } from './reactAppRuntimeEnv'
export * from './statsigGatingEnv'
export {
  CHAIN_ID_TO_ASSET_REPO_NETWORK,
  getUniswapMirrorLogoWebPathCandidates,
} from './uniswapMirrorLogoPaths'
export * from './unitTestRuntime'
