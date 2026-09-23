import {
  isBetaEnv,
  isDevEnv,
  isPlaywrightEnv,
  isProdEnv,
  isTestEnv,
  isUnitTestEnv,
  isUnitTestEnvFrom,
} from 'utilities/src/environment/env.web'

const UserAgentMock = jest.requireMock('utilities/src/platform')
jest.mock('utilities/src/platform', () => ({
  ...jest.requireActual('utilities/src/platform'),
}))

// Mutable view of process.env for tests (Node types mark env as read-only)
const env = process.env as Record<string, string | undefined>

describe('env', () => {
  beforeEach(() => {
    UserAgentMock.isInterface = false
    Object.keys(env).forEach((k) => delete env[k])
  })

  describe('isUnitTestEnvFrom', () => {
    it('should return true for Jest worker inputs', () => {
      expect(isUnitTestEnvFrom({ nodeEnv: 'development', jestWorkerId: '1' })).toBe(true)
    })

    it('should return true for Cypress inputs', () => {
      expect(isUnitTestEnvFrom({ nodeEnv: 'development', isCypress: true })).toBe(true)
    })

    it('should return false for Playwright E2E bundle inputs', () => {
      expect(
        isUnitTestEnvFrom({
          nodeEnv: 'development',
        }),
      ).toBe(false)
    })
  })

  describe('isUnitTestEnv', () => {
    it('should return true in Jest runner', () => {
      env.NODE_ENV = 'test'
      expect(isUnitTestEnv()).toBe(true)
    })

    it('should return true in Cypress', () => {
      env.NODE_ENV = 'development'
      window.Cypress = {}
      expect(isUnitTestEnv()).toBe(true)
      delete window.Cypress
    })
  })

  describe('isTestEnv', () => {
    it('should return true for Jest', () => {
      env.NODE_ENV = 'test'
      expect(isTestEnv()).toBe(true)
    })

    it('should return true for Playwright E2E bundle flag', () => {
      env.NODE_ENV = 'development'
      env.REACT_APP_PLAYWRIGHT_E2E = '1'
      expect(isPlaywrightEnv()).toBe(true)
      expect(isTestEnv()).toBe(true)
    })
  })

  describe('isPlaywrightEnv', () => {
    it('should return false', () => {
      expect(isPlaywrightEnv()).toBe(false)
    })

    it('should return true', () => {
      window.__playwright__binding__ = {}
      expect(isPlaywrightEnv()).toBe(true)
    })

    it('should return true when REACT_APP_PLAYWRIGHT_E2E=1 (Playwright webServer bundle)', () => {
      env.REACT_APP_PLAYWRIGHT_E2E = '1'
      expect(isPlaywrightEnv()).toBe(true)
    })
  })

  describe('isDevEnv', () => {
    it('should return false', () => {
      expect(isDevEnv()).toBe(false)
    })

    it('should return true', () => {
      UserAgentMock.isInterface = true
      env.NODE_ENV = 'development'
      expect(isDevEnv()).toBe(true)
    })
  })

  describe('isBetaEnv', () => {
    it('should return false', () => {
      expect(isBetaEnv()).toBe(false)
    })

    it('should return true', () => {
      UserAgentMock.isInterface = true
      env.REACT_APP_STAGING = 'true'
      expect(isBetaEnv()).toBe(true)
    })
  })

  describe('isProdEnv', () => {
    it('should return false', () => {
      expect(isProdEnv()).toBe(false)
    })

    it('should return true', () => {
      UserAgentMock.isInterface = true
      env.NODE_ENV = 'production'
      expect(isProdEnv()).toBe(true)
    })
  })
})
