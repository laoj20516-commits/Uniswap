import { existsSync } from 'fs'
import { resolve } from 'path'
import {
  DEFAULT_L1_TOKENLIST_URL,
  resolveL1TokenListInput,
} from './utils.js'

const PACKAGE_ROOT = resolve(__dirname, '..')
const OUTPUT_TOKENLIST = resolve(PACKAGE_ROOT, 'output/tokenlist.json')

describe('resolveL1TokenListInput', () => {
  const originalEnv = process.env

  beforeEach(() => {
    process.env = { ...originalEnv }
    delete process.env.INPUT_PATH
    delete process.env.INPUT_URL
  })

  afterAll(() => {
    process.env = originalEnv
  })

  it('uses INPUT_PATH when set and file exists', () => {
    if (!existsSync(OUTPUT_TOKENLIST)) {
      return
    }
    process.env.INPUT_PATH = 'packages/token-list-bridge-utils/output/tokenlist.json'
    const { source, resolvedFrom } = resolveL1TokenListInput()
    expect(resolvedFrom).toBe('INPUT_PATH')
    expect(existsSync(source)).toBe(true)
  })

  it('throws when INPUT_PATH is set but file is missing', () => {
    process.env.INPUT_PATH = 'packages/token-list-bridge-utils/output/does-not-exist.json'
    expect(() => resolveL1TokenListInput()).toThrow(/INPUT_PATH not found/)
  })

  it('uses INPUT_URL when set', () => {
    process.env.INPUT_URL = 'https://tokens.uniswap.org'
    const { source, resolvedFrom } = resolveL1TokenListInput()
    expect(resolvedFrom).toBe('INPUT_URL')
    expect(source).toBe('https://tokens.uniswap.org')
  })

  it('prefers INPUT_URL over default_output when both could apply', () => {
    process.env.INPUT_URL = 'https://example.com/list.json'
    const { resolvedFrom } = resolveL1TokenListInput()
    expect(resolvedFrom).toBe('INPUT_URL')
  })

  it('uses package output/tokenlist.json when no env and file exists', () => {
    if (!existsSync(OUTPUT_TOKENLIST)) {
      return
    }
    const { source, resolvedFrom } = resolveL1TokenListInput()
    expect(resolvedFrom).toBe('default_output')
    expect(source).toBe(OUTPUT_TOKENLIST)
  })

  it('declares tokens.uniswap.org as the final fallback URL', () => {
    expect(DEFAULT_L1_TOKENLIST_URL).toBe('https://tokens.uniswap.org')
  })
})
