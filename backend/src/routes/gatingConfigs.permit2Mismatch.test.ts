import { afterEach, describe, expect, it } from '@jest/globals'

import {
  DynamicConfigs,
  clearDynamicConfigCache,
  getDynamicConfigValue,
  reloadDynamicConfigOverrides,
} from './gatingConfigs.js'

const ENV_KEY = 'DYNAMIC_CONFIG_PERMIT2_MISMATCH_DELEGATES_DELEGATEADDRESSES'

describe('gatingConfigs permit2_mismatch_delegates', () => {
  const previous = process.env[ENV_KEY]

  afterEach(() => {
    if (previous === undefined) {
      delete process.env[ENV_KEY]
    } else {
      process.env[ENV_KEY] = previous
    }
    reloadDynamicConfigOverrides()
    clearDynamicConfigCache()
  })

  it('should default delegateAddresses to an empty array', () => {
    delete process.env[ENV_KEY]
    reloadDynamicConfigOverrides()
    clearDynamicConfigCache()

    expect(getDynamicConfigValue(DynamicConfigs.Permit2MismatchDelegates)).toEqual({
      delegateAddresses: [],
    })
  })

  it('should override delegateAddresses from JSON env (camelCase key via uppercase env)', () => {
    const alchemyMav2 = '0x69007702764179f14f51cdce752f4f775d74e139'
    process.env[ENV_KEY] = JSON.stringify([alchemyMav2])
    reloadDynamicConfigOverrides()
    clearDynamicConfigCache()

    expect(getDynamicConfigValue(DynamicConfigs.Permit2MismatchDelegates)).toEqual({
      delegateAddresses: [alchemyMav2],
    })
  })

  it('should return [] when env override is not a JSON array', () => {
    process.env[ENV_KEY] = 'not-an-array'
    reloadDynamicConfigOverrides()
    clearDynamicConfigCache()

    expect(getDynamicConfigValue(DynamicConfigs.Permit2MismatchDelegates)).toEqual({
      delegateAddresses: [],
    })
  })
})
