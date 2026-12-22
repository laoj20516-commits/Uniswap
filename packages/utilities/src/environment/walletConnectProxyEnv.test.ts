import {
  isWalletConnectPulseProxyEnabled,
  isWalletConnectVerifyWeb3ModalProxyEnabled,
} from 'utilities/src/environment/walletConnectProxyEnv'

const env = process.env as Record<string, string | undefined>

describe('walletConnectProxyEnv', () => {
  const savedNodeEnv = env.NODE_ENV
  const savedPulse = env.WALLETCONNECT_PULSE_PROXY_ENABLED

  afterEach(() => {
    env.NODE_ENV = savedNodeEnv
    if (savedPulse === undefined) {
      delete env.WALLETCONNECT_PULSE_PROXY_ENABLED
    } else {
      env.WALLETCONNECT_PULSE_PROXY_ENABLED = savedPulse
    }
  })

  describe('isWalletConnectPulseProxyEnabled', () => {
    it('should return false in development when WALLETCONNECT_PULSE_PROXY_ENABLED is unset', () => {
      env.NODE_ENV = 'development'
      delete env.WALLETCONNECT_PULSE_PROXY_ENABLED
      expect(isWalletConnectPulseProxyEnabled()).toBe(false)
    })

    it('should return true in development when WALLETCONNECT_PULSE_PROXY_ENABLED is 1', () => {
      env.NODE_ENV = 'development'
      env.WALLETCONNECT_PULSE_PROXY_ENABLED = '1'
      expect(isWalletConnectPulseProxyEnabled()).toBe(true)
    })

    it('should return false when WALLETCONNECT_PULSE_PROXY_ENABLED is 0', () => {
      env.NODE_ENV = 'production'
      env.WALLETCONNECT_PULSE_PROXY_ENABLED = '0'
      expect(isWalletConnectPulseProxyEnabled()).toBe(false)
    })

    it('should return true in production when WALLETCONNECT_PULSE_PROXY_ENABLED is unset', () => {
      env.NODE_ENV = 'production'
      delete env.WALLETCONNECT_PULSE_PROXY_ENABLED
      expect(isWalletConnectPulseProxyEnabled()).toBe(true)
    })
  })

  describe('isWalletConnectVerifyWeb3ModalProxyEnabled', () => {
    it('should return true in development when pulse proxy is off', () => {
      env.NODE_ENV = 'development'
      delete env.WALLETCONNECT_PULSE_PROXY_ENABLED
      expect(isWalletConnectVerifyWeb3ModalProxyEnabled()).toBe(true)
    })

    it('should return true in production when pulse proxy is enabled', () => {
      env.NODE_ENV = 'production'
      delete env.WALLETCONNECT_PULSE_PROXY_ENABLED
      expect(isWalletConnectVerifyWeb3ModalProxyEnabled()).toBe(true)
    })

    it('should return false in production when pulse proxy is explicitly disabled', () => {
      env.NODE_ENV = 'production'
      env.WALLETCONNECT_PULSE_PROXY_ENABLED = '0'
      expect(isWalletConnectVerifyWeb3ModalProxyEnabled()).toBe(false)
    })
  })
})
