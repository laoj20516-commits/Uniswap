/**
 * `transformResponse` 依赖 Cloudflare Workers 全局 `HTMLRewriter`。在 Node Jest 中挂载
 * test-utils stub（与生产 API 对齐），**不** mock `MetaTagInjector` / `getRequest` 模块。
 */
import type { Data } from './cache'
import { transformResponse } from './transformResponse'
import { HTMLRewriter } from '../test-utils/htmlRewriterStub'

beforeAll(() => {
  Object.assign(globalThis, { HTMLRewriter })
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'HTMLRewriter')
})

describe('transformResponse', () => {
  it('passes through HTML when data is undefined', async () => {
    const html = '<!DOCTYPE html><html><head></head><body>x</body></html>'
    const incoming = new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    const request = new Request('http://127.0.0.1:3000/foo')
    const out = await transformResponse(request, incoming, undefined)
    const text = await out.text()
    expect(text).toBe(html)
  })

  it('injects og/twitter meta into head when data is plain object (real HTMLRewriter)', async () => {
    const html = '<!DOCTYPE html><html><head><title>t</title></head><body></body></html>'
    const incoming = new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    const request = new Request('http://127.0.0.1:3000/explore')
    const data: Data = {
      title: 'Pool ABC',
      image: 'https://example.com/og.png',
      url: 'http://127.0.0.1:3000/pools/ethereum/0xabc',
    }

    const out = await transformResponse(request, incoming, data)
    const text = await out.text()

    expect(text).toContain('property="og:title"')
    expect(text).toContain('content="Pool ABC"')
    expect(text).toContain('property="og:image"')
    expect(text).toContain('https://example.com/og.png')
    expect(text).toContain('property="twitter:card"')
    expect(text).toContain('summary_large_image')
  })

  it('still returns original body when rewriter throws (resilience)', async () => {
    const incoming = new Response('not html', { status: 200, headers: { 'content-type': 'text/plain' } })
    const request = new Request('http://127.0.0.1:3000/plain')
    const data: Data = {
      title: 'T',
      image: 'https://example.com/i.png',
      url: 'http://127.0.0.1:3000/u',
    }
    const out = await transformResponse(request, incoming, data)
    const text = await out.text()
    expect(text).toBe('not html')
  })
})
