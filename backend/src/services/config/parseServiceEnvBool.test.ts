import { describe, expect, it } from '@jest/globals'
import { parseServiceEnvBool, parseServiceEnvBoolFromRaw } from './parseServiceEnvBool.js'

describe('parseServiceEnvBool', () => {
  it('should return default when unset or empty', () => {
    delete process.env._PSB_TEST
    expect(parseServiceEnvBool('_PSB_TEST', true)).toBe(true)
    expect(parseServiceEnvBool('_PSB_TEST', false)).toBe(false)
    process.env._PSB_TEST = ''
    expect(parseServiceEnvBool('_PSB_TEST', true)).toBe(true)
    delete process.env._PSB_TEST
  })

  it('should parse true/1/yes/on and false/0/no/off', () => {
    process.env._PSB_TEST = 'true'
    expect(parseServiceEnvBool('_PSB_TEST', false)).toBe(true)
    process.env._PSB_TEST = 'FALSE'
    expect(parseServiceEnvBool('_PSB_TEST', true)).toBe(false)
    process.env._PSB_TEST = '1'
    expect(parseServiceEnvBool('_PSB_TEST', false)).toBe(true)
    delete process.env._PSB_TEST
  })
})

describe('parseServiceEnvBoolFromRaw', () => {
  it('should return default when undefined or empty', () => {
    expect(parseServiceEnvBoolFromRaw(undefined, true)).toBe(true)
    expect(parseServiceEnvBoolFromRaw(undefined, false)).toBe(false)
    expect(parseServiceEnvBoolFromRaw('', true)).toBe(true)
  })

  it('should parse true/1/yes/on and false/0/no/off', () => {
    expect(parseServiceEnvBoolFromRaw('true', false)).toBe(true)
    expect(parseServiceEnvBoolFromRaw('FALSE', true)).toBe(false)
    expect(parseServiceEnvBoolFromRaw('1', false)).toBe(true)
  })
})
