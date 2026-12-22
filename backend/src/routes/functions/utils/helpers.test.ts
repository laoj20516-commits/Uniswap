/**
 * buildMetaTags 描述字段与 Edge MetaTagInjector 对齐：见 shared-cloud resolveMetaDescriptionContent。
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toContain: (s: string) => void
  not: { toContain: (s: string) => void }
  toBe: (v: unknown) => void
}

import type { Data } from '../types.js'
import { buildMetaTags, clearFetchIndexHtmlCacheForTests, fetchIndexHtml, isProcessedSpaIndexHtml } from './helpers.js'

type MetaPayload = Data & { description?: string }

function basePayload(overrides: Partial<MetaPayload> = {}): MetaPayload {
  return {
    title: 'Title',
    image: '',
    url: 'https://app.example/',
    ...overrides,
  }
}

describe('buildMetaTags', () => {
  const requestUrl = 'https://app.example/path'

  it('should use name for description meta when description is absent', () => {
    const html = buildMetaTags(
      basePayload({ name: 'Pool A / B' }),
      requestUrl,
    )
    expect(html).toContain('name="description"')
    expect(html).toContain('content="Pool A / B"')
    expect(html).toContain('property="og:description"')
  })

  it('should prefer description over name when both are set', () => {
    const html = buildMetaTags(
      basePayload({ name: 'Short', description: 'Longer blurb' }),
      requestUrl,
    )
    expect(html).toContain('content="Longer blurb"')
    expect(html).not.toContain('content="Short"')
  })

  it('should fall back to name when description is empty string', () => {
    const html = buildMetaTags(
      basePayload({ name: 'OnlyName', description: '' }),
      requestUrl,
    )
    expect(html).toContain('content="OnlyName"')
    expect(html).toContain('property="og:description"')
  })

  it('should fall back to name when description is whitespace-only', () => {
    const html = buildMetaTags(
      basePayload({ name: 'N', description: '  \t  ' }),
      requestUrl,
    )
    expect(html).toContain('content="N"')
  })

  it('should omit description meta when both description and name are empty or whitespace', () => {
    const html = buildMetaTags(
      basePayload({ name: '  ', description: '' }),
      requestUrl,
    )
    expect(html).not.toContain('name="description"')
    expect(html).not.toContain('property="og:description"')
  })
})

describe('isProcessedSpaIndexHtml', () => {
  it('should reject CRA public template with %PUBLIC_URL%', () => {
    expect(isProcessedSpaIndexHtml('%PUBLIC_URL%/legacy-path-redirect.js')).toBe(false)
  })

  it('should accept webpack shell with root mount point', () => {
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="/static/js/bundle.js"></script></body></html>`
    expect(isProcessedSpaIndexHtml(html)).toBe(true)
  })
})

describe('fetchIndexHtml cache', () => {
  it('should return the same shell string on back-to-back calls within TTL', async () => {
    clearFetchIndexHtmlCacheForTests()
    process.env.META_INDEX_HTML_CACHE_TTL_MS = '60000'
    process.env.META_INDEX_HTML_FETCH_TIMEOUT_MS = '500'
    // Force disk fallback: unreachable origin with short timeout.
    process.env.META_PAGE_BASE_URL = 'http://127.0.0.1:9'
    const a = await fetchIndexHtml()
    const b = await fetchIndexHtml()
    expect(a).toBe(b)
    expect(a.length > 100).toBe(true)
    clearFetchIndexHtmlCacheForTests()
    delete process.env.META_INDEX_HTML_CACHE_TTL_MS
    delete process.env.META_INDEX_HTML_FETCH_TIMEOUT_MS
    delete process.env.META_PAGE_BASE_URL
  })
})
