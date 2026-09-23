import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import getNetworkLogoUrl from './getNetworkLogoURL'

/** Live HTTP — requires Wrangler Pages on :3000 (`yarn test:cloud` globalSetup). */
const WEB_ORIGIN = (process.env.CLOUD_TEST_WEB_ORIGIN ?? 'http://127.0.0.1:3000').replace(/\/$/, '')

/** DOM fetch shape; `@cloudflare/workers-types` `Response` typings omit common fields. */
type HeadResponse = { ok: boolean; headers: { get(name: string): string | null } }

describe('getNetworkLogoURL live assets', () => {
  it('HEADs a real chain logo from the running web origin (no module mocks)', async () => {
    const url = getNetworkLogoUrl(Chain.Base, WEB_ORIGIN)
    expect(url).toContain('/images/logos/Base_Logo.png')

    const res = (await fetch(url, { method: 'HEAD', redirect: 'follow' })) as HeadResponse
    expect(res.ok).toBe(true)
    const ct = res.headers.get('content-type') ?? ''
    expect(ct).toMatch(/image\//i)
  }, 20_000)
})
