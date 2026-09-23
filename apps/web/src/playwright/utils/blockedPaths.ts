import type { Page } from '@playwright/test'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'

/**
 * Inject `x:blocked-paths` the same way production HTML would: into the document `<head>`
 * before app bootstrap, plus an early init script so SPA soft-loads still see the meta.
 */
export async function addBlockedPathsMeta(page: Page, content: string): Promise<void> {
  await page.route('**/*', async (route) => {
    const request = route.request()
    if (request.resourceType() !== 'document') {
      await route.continue()
      return
    }
    const response = await route.fetch()
    const headers = response.headers()
    const contentType = headers['content-type'] || ''
    if (!contentType.includes('text/html')) {
      await route.fulfill({ response })
      return
    }
    let body = await response.text()
    const metaTag = `<meta property="x:blocked-paths" content="${content}">`
    if (body.includes('x:blocked-paths')) {
      await route.fulfill({ response, body })
      return
    }
    if (body.includes('<head>')) {
      body = body.replace('<head>', `<head>${metaTag}`)
    } else if (body.includes('<head ')) {
      body = body.replace(/<head\s[^>]*>/, (m) => `${m}${metaTag}`)
    } else {
      body = `${metaTag}${body}`
    }
    await route.fulfill({
      status: response.status(),
      headers,
      body,
    })
  })
  await page.addInitScript((blockedPaths) => {
    if (document.querySelector('meta[property="x:blocked-paths"]')) {
      return
    }
    const meta = document.createElement('meta')
    meta.setAttribute('property', 'x:blocked-paths')
    meta.setAttribute('content', blockedPaths)
    ;(document.head ?? document.documentElement).appendChild(meta)
  }, content)
}

/** Cypress `visitWithBlockedPathsMeta` parity: inject meta, navigate, wait for auto-connect. */
export async function gotoWithBlockedPathsMeta(
  page: Page,
  path: string,
  blockedPathsContent: string,
): Promise<void> {
  await addBlockedPathsMeta(page, blockedPathsContent)
  await gotoWithWalletAutoConnected(page, path)
}
