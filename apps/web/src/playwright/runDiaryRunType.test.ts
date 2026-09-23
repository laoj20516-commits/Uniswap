/**
 * `.tmp/playwright/<run-type>/` must mirror the specs that actually ran
 * (e.g. `universal-search`, `wallet`) instead of collapsing into `test`.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports -- CJS run-diary helpers (Playwright config load path)
const runDiary = require('../../playwright/run-diary.cjs') as {
  collectPlaywrightSpecFilterArgs: (argv: string[]) => string[]
  inferPlaywrightRunTypeFromSpecArgs: (argv: string[]) => string | null
  toRunTypeSlug: (specArg: string) => string | null
}

const { collectPlaywrightSpecFilterArgs, inferPlaywrightRunTypeFromSpecArgs, toRunTypeSlug } = runDiary

describe('playwright run diary run-type inference', () => {
  describe('toRunTypeSlug', () => {
    it('should slug a spec file to its page name', () => {
      expect(toRunTypeSlug('src/pages/Pool/Pool.e2e.test.ts')).toBe('pool')
    })

    it('should slug a directory filter to its last segment', () => {
      expect(toRunTypeSlug('src/pages/Pool/')).toBe('pool')
    })

    it('should kebab-case CamelCase spec names', () => {
      expect(toRunTypeSlug('src/pages/UniversalSearch.e2e.test.ts')).toBe('universal-search')
      expect(toRunTypeSlug('src/pages/MiniPortfolio/MiniPortfolioPools.e2e.test.ts')).toBe(
        'mini-portfolio-pools',
      )
    })

    it('should keep the historical wallet folder for WalletConnection specs', () => {
      expect(toRunTypeSlug('src/pages/App/WalletConnection.connect.e2e.test.ts')).toBe('wallet')
      expect(toRunTypeSlug('src/pages/App/WalletConnection.disconnect.e2e.test.ts')).toBe('wallet')
      expect(toRunTypeSlug('src/pages/App/WalletConnection.switchNetwork.formSync.e2e.test.ts')).toBe(
        'wallet',
      )
    })

    it('should normalize windows separators', () => {
      expect(toRunTypeSlug('src\\pages\\Redirects.basic.e2e.test.ts')).toBe('redirects-basic')
    })

    it('should return null when no usable segment remains', () => {
      expect(toRunTypeSlug('')).toBeNull()
    })
  })

  describe('collectPlaywrightSpecFilterArgs', () => {
    it('should ignore CLI flags and keep only spec filters', () => {
      expect(
        collectPlaywrightSpecFilterArgs([
          'node',
          'playwright',
          'test',
          '--workers=1',
          '--project=chromium',
          'src/pages/Pool/Pool.e2e.test.ts',
        ]),
      ).toEqual(['src/pages/Pool/Pool.e2e.test.ts'])
    })

    it('should return empty list for an unfiltered run', () => {
      expect(collectPlaywrightSpecFilterArgs(['node', 'playwright', 'test', '--workers=1'])).toEqual([])
    })
  })

  describe('inferPlaywrightRunTypeFromSpecArgs', () => {
    it('should return a single slug for one selected spec', () => {
      expect(
        inferPlaywrightRunTypeFromSpecArgs(['node', 'playwright', 'test', 'src/pages/Pool/Pool.e2e.test.ts']),
      ).toBe('pool')
    })

    it('should join distinct slugs when several specs are selected', () => {
      expect(
        inferPlaywrightRunTypeFromSpecArgs([
          'node',
          'playwright',
          'test',
          'src/pages/Redirects.basic.e2e.test.ts',
          'src/pages/Pool/Pool.e2e.test.ts',
        ]),
      ).toBe('pool+redirects-basic')
    })

    it('should dedupe slugs pointing at the same page', () => {
      expect(
        inferPlaywrightRunTypeFromSpecArgs([
          'node',
          'playwright',
          'test',
          'src/pages/Pool/',
          'src/pages/Pool/Pool.e2e.test.ts',
        ]),
      ).toBe('pool')
    })

    it('should return null for a full unfiltered run so the diary stays `test`', () => {
      expect(inferPlaywrightRunTypeFromSpecArgs(['node', 'playwright', 'test', '--workers=1'])).toBeNull()
    })
  })
})