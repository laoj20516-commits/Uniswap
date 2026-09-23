import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'

import { fetchTokenListByUrl } from 'state/lists/api'

/**
 * Integration tests: real `fetchTokenList` → `resolveENSContentHash` + `RPC_PROVIDERS` wiring from
 * `api.ts`（不 mock 模块）。`file:` 列表由 `fetchTokenList` 在 Node 下经 `fs` 读取，不依赖 undici / 替换 global.fetch。
 */
describe('fetchTokenListByUrl', () => {
  const webRoot = path.join(__dirname, '..', '..', '..')
  const baSecListPath = path.join(
    webRoot,
    'public',
    'web',
    'raw.githubusercontent.com',
    'The-Blockchain-Association',
    'sec-notice-list',
    'master',
    'ba-sec-list.json',
  )
  const uniswapDefaultListPath = path.join(
    webRoot,
    'public',
    'web',
    'gateway.ipfs.io',
    'ipns',
    'tokens.uniswap.org',
    'default.json',
  )

  it('has committed token list fixtures on disk', () => {
    expect(fs.existsSync(baSecListPath)).toBe(true)
    expect(fs.existsSync(uniswapDefaultListPath)).toBe(true)
  })

  it('fetches and validates the BA SEC fixture via file URL (production stack)', async () => {
    const list = await fetchTokenListByUrl(pathToFileURL(baSecListPath).href)
    expect(list.name).toBe('BA ERC20 SEC Action')
    expect(list.tokens.length).toBeGreaterThan(0)
  })

  it('fetches the Uniswap default fixture with skipValidation (large list, same wiring)', async () => {
    const list = await fetchTokenListByUrl(pathToFileURL(uniswapDefaultListPath).href, true)
    expect(list.name).toBe('Uniswap Labs Default')
    expect(Array.isArray(list.tokens)).toBe(true)
    expect(list.tokens.length).toBeGreaterThan(100)
  })
})
