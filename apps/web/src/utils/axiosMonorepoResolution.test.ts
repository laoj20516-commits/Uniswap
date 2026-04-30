/**
 * Locks Jest `^axios$` → `packages/axios` (see `config/monorepo-webpack-sdk-aliases.cjs`) so tests match webpack.
 */
describe('axios monorepo resolution', () => {
  it('should resolve bare axios to packages/axios workspace entry', () => {
    const resolved = require.resolve('axios') as string
    const normalized = resolved.replace(/\\/g, '/')
    expect(normalized).toMatch(/packages\/axios\//)
    expect(normalized).toContain('index.browser.ts')
  })
})
