/**
 * buildMetaTags 描述字段与 Edge MetaTagInjector 对齐：见 shared-cloud resolveMetaDescriptionContent。
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toContain: (s: string) => void
  not: { toContain: (s: string) => void }
}

import type { Data } from '../types.js'
import { buildMetaTags } from './helpers.js'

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
