import { installDevConsoleNoiseFilters } from 'devConsoleNoiseFilters'

describe('installDevConsoleNoiseFilters', () => {
  it('should suppress Reown preferred-account StorageUtil info noise in development', () => {
    const savedInfo = console.info
    const savedEnv = { ...process.env }
    process.env = { ...savedEnv, ...{ NODE_ENV: 'development' } }
    const calls: unknown[][] = []
    try {
      // eslint-disable-next-line no-console
      console.info = (...args: unknown[]) => {
        calls.push(args)
      }
      installDevConsoleNoiseFilters()
      // eslint-disable-next-line no-console
      console.info('Unable to get preferred account types')
      // eslint-disable-next-line no-console
      console.info('hello')
      expect(calls).toEqual([['hello']])
    } finally {
      // eslint-disable-next-line no-console
      console.info = savedInfo
      process.env = { ...savedEnv }
    }
  })

  it('should no-op in production without throwing', () => {
    const savedEnv = { ...process.env }
    const savedInfo = console.info
    process.env = { ...savedEnv, ...{ NODE_ENV: 'production' } }
    try {
      // eslint-disable-next-line no-console
      expect(() => installDevConsoleNoiseFilters()).not.toThrow()
    } finally {
      // eslint-disable-next-line no-console
      console.info = savedInfo
      process.env = { ...savedEnv }
    }
  })
})
