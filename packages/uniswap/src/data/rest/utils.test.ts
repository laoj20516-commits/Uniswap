import { ProtectionInfo as ProtectionInfoProtobuf } from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
import {
  ProtectionAttackType,
  ProtectionResult,
  SafetyLevel,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { parseProtectionInfo, parseSafetyLevel } from 'uniswap/src/data/rest/utils'
import { getLogger } from 'utilities/src/logger/logger'

jest.mock('utilities/src/logger/logger', () => {
  const mock = {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    setDatadogEnabled: jest.fn(),
  }
  return { getLogger: (): typeof mock => mock }
})

describe('data/rest/utils', () => {
  beforeEach(() => {
    jest.mocked(getLogger().warn).mockClear()
  })

  describe('parseSafetyLevel', () => {
    it('should return undefined for empty input', () => {
      expect(parseSafetyLevel(undefined)).toBeUndefined()
      expect(parseSafetyLevel('')).toBeUndefined()
    })

    it('should return the value when it matches GraphQL SafetyLevel', () => {
      expect(parseSafetyLevel(SafetyLevel.Verified)).toBe(SafetyLevel.Verified)
    })

    it('should return undefined and warn for unknown safetyLevel strings', () => {
      expect(parseSafetyLevel('not-a-real-level')).toBeUndefined()
      expect(getLogger().warn).toHaveBeenCalled()
    })
  })

  describe('parseProtectionInfo', () => {
    it('should return undefined when input is missing', () => {
      expect(parseProtectionInfo(undefined)).toBeUndefined()
    })

    it('should map valid protobuf protection strings to GraphQL enums', () => {
      const proto = {
        result: ProtectionResult.Benign.toLowerCase(),
        attackTypes: [ProtectionAttackType.Honeypot.toLowerCase()],
      } as ProtectionInfoProtobuf

      const out = parseProtectionInfo(proto)
      expect(out).toEqual({
        result: ProtectionResult.Benign,
        attackTypes: [ProtectionAttackType.Honeypot],
      })
    })

    it('should return undefined when result string is invalid', () => {
      const proto = {
        result: 'totally_invalid',
        attackTypes: [],
      } as unknown as ProtectionInfoProtobuf
      expect(parseProtectionInfo(proto)).toBeUndefined()
      expect(getLogger().warn).toHaveBeenCalled()
    })
  })
})
