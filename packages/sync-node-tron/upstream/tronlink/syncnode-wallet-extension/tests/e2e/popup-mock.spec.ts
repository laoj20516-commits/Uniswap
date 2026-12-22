import {test, expect, chromium} from '@playwright/test'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import fs from 'node:fs'
import os from 'node:os'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const extDir = path.join(root, '.output', 'chrome-mv3')

test.describe('SyncNode wallet popup (mock)', () => {
  test.skip(!fs.existsSync(extDir), 'Run npm run build first (.output/chrome-mv3 missing)')

  test('loads popup, switches network, approve/reject without broadcast', async () => {
    test.setTimeout(120_000)

    const userDataDir = fs.mkdtempSync(
      path.join(process.env.TEMP || os.tmpdir(), 'sn-wallet-ext-'),
    )

    // Extensions require non-classic-headless Chromium.
    const context = await chromium.launchPersistentContext(userDataDir, {
      headless: false,
      args: [
        '--headless=new',
        `--disable-extensions-except=${extDir}`,
        `--load-extension=${extDir}`,
      ],
    })

    try {
      let background = context.serviceWorkers()[0]
      if (!background) {
        background = await context.waitForEvent('serviceworker', {timeout: 60_000})
      }
      const extensionId = new URL(background.url()).host
      const page = await context.newPage()
      await page.goto(`chrome-extension://${extensionId}/popup.html`, {
        waitUntil: 'domcontentloaded',
        timeout: 30_000,
      })

      await expect(page.getByTestId('syncnode-wallet-popup')).toBeVisible({
        timeout: 30_000,
      })
      await expect(page.getByTestId('account-address')).toContainText('Mock')

      await page.getByTestId('network-select').selectOption('mainnet')
      await page.getByTestId('tx-btn').click()
      await expect(page.getByTestId('approval-panel')).toBeVisible()
      await expect(page.getByTestId('tx-preview')).toContainText('mock')
      await page.getByTestId('reject-btn').click()
      await expect(page.getByTestId('last-decision')).toContainText('reject')
      await expect(page.getByTestId('last-decision')).toContainText(
        'broadcastAttempted=false',
      )

      await page.getByTestId('connect-btn').click()
      await page.getByTestId('approve-btn').click()
      await expect(page.getByTestId('connected-flag')).toHaveText('connected')
    } finally {
      await context.close()
      fs.rmSync(userDataDir, {recursive: true, force: true})
    }
  })
})
