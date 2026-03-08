import { isBetaEnv, isDevEnv, isPlaywrightEnv, isProdEnv, isTestEnv } from 'utilities/src/environment/env.web'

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

  describe('isTestEnv', () => {
    it('should return true', () => {
      env.NODE_ENV = 'test'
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
