/**
 * 仅用于泄漏排查：`yarn test:open-handles` / `test:open-handles:workers`。
 * 关闭 forceExit、拉长 openHandlesTimeout，便于 `--detectOpenHandles` 打印未关闭句柄。
 * 日常 `jest.config.js` 在 CI 或显式 JEST_FORCE_EXIT 时仍可使用 forceExit（见 jest.config.js）。
 */
import baseModule from './jest.config.js'

const base = baseModule.default ?? baseModule

export default {
  ...base,
  forceExit: false,
  openHandlesTimeout: 120_000,
}
