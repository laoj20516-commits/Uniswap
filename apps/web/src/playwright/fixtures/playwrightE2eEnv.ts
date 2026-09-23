/** Playwright 自起栈（`playwright.config.ts` webServer + 本文件顶层 `PLAYWRIGHT_E2E`）。 */
export function isPlaywrightE2eProcess(): boolean {
  return process.env.PLAYWRIGHT_E2E === '1' || process.env.PLAYWRIGHT_E2E === 'true'
}
