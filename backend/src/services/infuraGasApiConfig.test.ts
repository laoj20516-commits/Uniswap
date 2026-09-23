import { afterEach, describe, expect, it } from '@jest/globals'
import { isInfuraGasApiConfigured, resolveInfuraGasApiBaseUrl } from './infuraGasApiConfig.js'

describe('infuraGasApiConfig', () => {
  afterEach(() => {
    delete process.env.INFURA_GAS_API_URL
    delete process.env.INFURA_KEY
    delete process.env.REACT_APP_INFURA_KEY
  })

  it('should prefer explicit INFURA_GAS_API_URL', () => {
    process.env.INFURA_GAS_API_URL = 'https://gas.api.infura.io/v3/explicit/'
    expect(resolveInfuraGasApiBaseUrl()).toBe('https://gas.api.infura.io/v3/explicit')
  })

  it('should derive base URL from INFURA_KEY when gas URL unset', () => {
    process.env.INFURA_KEY = 'my-project-id'
    expect(resolveInfuraGasApiBaseUrl()).toBe('https://gas.api.infura.io/v3/my-project-id')
    expect(isInfuraGasApiConfigured()).toBe(true)
  })

  it('should return null when neither gas URL nor project id is set', () => {
    expect(resolveInfuraGasApiBaseUrl()).toBeNull()
    expect(isInfuraGasApiConfigured()).toBe(false)
  })
})
