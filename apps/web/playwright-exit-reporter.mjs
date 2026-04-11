/**
 * 跑完用例并写完各 reporter（含 JSON/JUnit）后立刻 process.exit，避免 Node 因残留句柄长时间不退出
 * （Playwright 默认会先 gracefullyClose，卡住时最多再等 ~30s）。
 * 需要保留原行为时：`PLAYWRIGHT_NO_FORCE_EXIT=1` 或 `true`
 */
export default class PlaywrightExitReporter {
  constructor() {
    /** @type {import('@playwright/test/reporter').FullResult['status']} */
    this._status = 'passed'
  }

  /** @param {import('@playwright/test/reporter').FullResult} result */
  onEnd(result) {
    this._status = result.status
  }

  async onExit() {
    const skip =
      process.env.PLAYWRIGHT_NO_FORCE_EXIT === '1' || process.env.PLAYWRIGHT_NO_FORCE_EXIT === 'true'
    if (skip) {
      return
    }
    const code =
      this._status === 'interrupted' ? 130 : this._status === 'passed' ? 0 : 1
    setImmediate(() => {
      process.exit(code)
    })
  }
}
