import { existsSync } from 'node:fs'
import path from 'node:path'
import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  NETWORK_LOGO_FILENAME_BY_CHAIN,
  NETWORK_LOGO_PUBLIC_ROOT,
  buildNetworkLogoUrl,
} from './networkLogoPaths'
import {
  NETWORK_LOGO_STATIC_DIRS,
  WEB_APP_ROOT,
  resolveNetworkLogoFilesystemDir,
} from './networkLogoPaths.disk'

const WEB_ORIGIN = 'https://app.uniswap.org'

describe('networkLogoPaths production static assets', () => {
  it('maps public URL root to on-disk search dirs under apps/web', () => {
    expect(NETWORK_LOGO_STATIC_DIRS).toEqual([
      path.join(WEB_APP_ROOT, 'public/images/logos'),
      path.join(WEB_APP_ROOT, 'build/images/logos'),
    ])
    // CI / clean checkout only has `public/`; `build/` appears after CRA build.
    expect(NETWORK_LOGO_STATIC_DIRS.some((dir) => existsSync(dir))).toBe(true)
    expect(existsSync(path.join(WEB_APP_ROOT, 'public/images/logos'))).toBe(true)
  })

  it.each(
    Object.entries(NETWORK_LOGO_FILENAME_BY_CHAIN) as [Chain, string][],
  )('has %s logo file on disk for URL %s', (chain, filename) => {
    const url = buildNetworkLogoUrl(WEB_ORIGIN, chain)
    expect(url).toBe(`${WEB_ORIGIN}${NETWORK_LOGO_PUBLIC_ROOT}/${filename}`)

    const dir = resolveNetworkLogoFilesystemDir(filename)
    expect(dir).not.toBeNull()
    expect(existsSync(path.join(dir!, filename))).toBe(true)
  })
})
