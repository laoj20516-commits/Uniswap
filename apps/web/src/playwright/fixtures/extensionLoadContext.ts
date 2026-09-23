/**
 * Playwright fixture: Chromium persistent profile + `--load-extension` for Extension Passkey E2E.
 *
 * Discovers the unpacked Extension ID from the MV3 service worker URL (path-dependent; do not hardcode).
 * Pair with project `chromium-extension` (`*.extension.e2e.test.ts`); headed only.
 */
import { expect, test as base, chromium, type BrowserContext, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setupWebAuthn } from 'playwright/mocks/webAuthn'
import { addPlaywrightBindingInitScript } from 'utilities/src/environment/playwrightBinding'

const REPO_ROOT = path.resolve(__dirname, '../../../../..')
export const EXTENSION_DEV_DIR = path.resolve(REPO_ROOT, 'apps/extension/dev')

export type ExtensionLoadFixtures = {
  context: BrowserContext
  page: Page
  extensionId: string
  extensionOrigin: string
}

function extensionManifestPath(): string {
  return path.join(EXTENSION_DEV_DIR, 'manifest.json')
}

export function isExtensionDevBuildPresent(): boolean {
  return fs.existsSync(extensionManifestPath())
}

function resolveExtensionE2eBaseURL(projectBaseURL: unknown): string {
  const fromProject = typeof projectBaseURL === 'string' ? projectBaseURL.trim() : ''
  const raw =
    fromProject ||
    process.env.REACT_APP_DOMAIN?.trim() ||
    process.env.DOMAIN?.trim() ||
    'http://localhost:3000'
  return raw.replace(/\/$/, '')
}

async function waitForExtensionId(context: BrowserContext): Promise<string> {
  let worker = context.serviceWorkers()[0]
  if (!worker) {
    worker = await context.waitForEvent('serviceworker', { timeout: 60_000 })
  }
  const workerUrl = worker.url()
  const match = /^chrome-extension:\/\/([^/]+)\//.exec(workerUrl)
  if (!match?.[1]) {
    throw new Error(`Could not parse Extension ID from service worker URL: ${workerUrl}`)
  }
  return match[1]
}

/**
 * MV3 install / `--load-extension` often opens `onboarding.html` in the background and steals
 * window focus — `navigator.credentials.create/get` then hangs (NotAllowedError / no presence).
 * Close those tabs so Web CreateWallet and popup Sign In keep focus on the active page.
 */
export async function closeAutoOpenedExtensionPages(context: BrowserContext): Promise<void> {
  for (const p of context.pages()) {
    if (p.url().startsWith('chrome-extension://') && p.url().includes('onboarding.html')) {
      await p.close().catch(() => undefined)
    }
  }
}

export async function openExtensionOnboarding(context: BrowserContext, extensionId: string): Promise<Page> {
  await closeAutoOpenedExtensionPages(context)
  const onboarding = await context.newPage()
  await onboarding.goto(`chrome-extension://${extensionId}/onboarding.html#/onboarding`, {
    waitUntil: 'domcontentloaded',
  })
  await onboarding.bringToFront()
  return onboarding
}

export const test = base.extend<ExtensionLoadFixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture signature
  context: async ({}, use, testInfo) => {
    test.skip(
      !isExtensionDevBuildPresent(),
      `Missing ${extensionManifestPath()}. Run yarn playwright:extension:ensure-dev (or yarn extension start once).`,
    )

    const baseURL = resolveExtensionE2eBaseURL(testInfo.project.use.baseURL)
    const userDataDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pw-ext-'))
    // Chromium on Windows prefers forward slashes in --load-extension.
    const extensionPath = EXTENSION_DEV_DIR.replace(/\\/g, '/')
    const context = await chromium.launchPersistentContext(userDataDir, {
      // Bundled Chromium: branded Chrome often blocks `--load-extension`. Side-panel gate uses
      // `isPlaywrightEnv()` when `chrome.sidePanel` is absent (see apps/extension chrome.ts).
      channel: 'chromium',
      headless: false,
      baseURL,
      extraHTTPHeaders: {
        origin: baseURL,
      },
      viewport: testInfo.project.use.viewport ?? { width: 1280, height: 720 },
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    })

    await context.addInitScript(() => {
      window.__playwright__binding__ = true
    })

    try {
      await use(context)
    } finally {
      await context.close()
      await fs.promises.rm(userDataDir, { recursive: true, force: true }).catch(() => undefined)
    }
  },

  page: async ({ context }, use) => {
    // After --load-extension, pages()[0] may be an extension surface — always use a clean web tab
    // so CreateWallet / unitags hit localhost (same-origin CRA proxy), not chrome-extension://.
    await closeAutoOpenedExtensionPages(context)
    const page = await context.newPage()
    await addPlaywrightBindingInitScript(page)
    await setupWebAuthn(page)
    await page.bringToFront()
    await use(page)
  },

  extensionId: async ({ context }, use) => {
    const id = await waitForExtensionId(context)
    await use(id)
  },

  extensionOrigin: async ({ extensionId }, use) => {
    await use(`chrome-extension://${extensionId}`)
  },
})

export { expect }
