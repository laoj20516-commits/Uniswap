import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime'

/** Mutable view for tests; `ProcessEnv` marks some keys readonly in @types/node. */
const env = process.env as Record<string, string | undefined>

function setEnv(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete env[key]
  } else {
    env[key] = value
  }
}

describe('isUnitTestRuntime', () => {
  const saved = {
    NODE_ENV: process.env.NODE_ENV,
    JEST_WORKER_ID: process.env.JEST_WORKER_ID,
    VITEST: process.env.VITEST,
  }

  afterEach(() => {
    setEnv('NODE_ENV', saved.NODE_ENV)
    setEnv('JEST_WORKER_ID', saved.JEST_WORKER_ID)
    setEnv('VITEST', saved.VITEST)
  })

  it('returns false when NODE_ENV is not test and no Jest/Vitest markers', () => {
    setEnv('NODE_ENV', 'development')
    delete env.JEST_WORKER_ID
    delete env.VITEST
    expect(isUnitTestRuntime()).toBe(false)
  })

  it('returns true when NODE_ENV is test', () => {
    setEnv('NODE_ENV', 'test')
    delete env.JEST_WORKER_ID
    delete env.VITEST
    expect(isUnitTestRuntime()).toBe(true)
  })

  it('returns true when JEST_WORKER_ID is set', () => {
    setEnv('NODE_ENV', 'development')
    setEnv('JEST_WORKER_ID', '1')
    delete env.VITEST
    expect(isUnitTestRuntime()).toBe(true)
  })

  it('returns true when VITEST is true', () => {
    setEnv('NODE_ENV', 'development')
    delete env.JEST_WORKER_ID
    setEnv('VITEST', 'true')
    expect(isUnitTestRuntime()).toBe(true)
  })
})
