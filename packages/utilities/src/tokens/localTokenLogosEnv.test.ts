import { isLocalTokenLogosPreferred } from 'utilities/src/tokens/localTokenLogosEnv'

describe(isLocalTokenLogosPreferred, () => {
  const key = 'REACT_APP_USE_LOCAL_TOKEN_LOGOS'
  const env = process.env as Record<string, string | undefined>

  afterEach(() => {
    delete env[key]
  })

  it('returns true when env is true or 1', () => {
    env[key] = 'true'
    expect(isLocalTokenLogosPreferred()).toBe(true)
    env[key] = '1'
    expect(isLocalTokenLogosPreferred()).toBe(true)
  })

  it('returns false when env is false or 0', () => {
    env[key] = 'false'
    expect(isLocalTokenLogosPreferred()).toBe(false)
    env[key] = '0'
    expect(isLocalTokenLogosPreferred()).toBe(false)
  })

  it('defaults to true in development when env is unset', () => {
    const savedNodeEnv = env.NODE_ENV
    delete env[key]
    env.NODE_ENV = 'development'
    expect(isLocalTokenLogosPreferred()).toBe(true)
    env.NODE_ENV = savedNodeEnv
  })

  it('defaults to false in production when env is unset', () => {
    const savedNodeEnv = env.NODE_ENV
    delete env[key]
    env.NODE_ENV = 'production'
    expect(isLocalTokenLogosPreferred()).toBe(false)
    env.NODE_ENV = savedNodeEnv
  })
})
