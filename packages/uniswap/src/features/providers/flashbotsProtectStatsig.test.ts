import { parseFlashbotsMevRefundsFromStatsigValue } from 'uniswap/src/features/providers/flashbotsProtectStatsig'

describe('parseFlashbotsMevRefundsFromStatsigValue', () => {
  it('should return undefined for empty / null', () => {
    expect(parseFlashbotsMevRefundsFromStatsigValue(null)).toBeUndefined()
    expect(parseFlashbotsMevRefundsFromStatsigValue(undefined)).toBeUndefined()
    expect(parseFlashbotsMevRefundsFromStatsigValue('')).toBeUndefined()
    expect(parseFlashbotsMevRefundsFromStatsigValue('   ')).toBeUndefined()
  })

  it('should parse valid JSON string', () => {
    const json = JSON.stringify([
      { address: '0x1111111111111111111111111111111111111111', percent: 40 },
      { address: '0x2222222222222222222222222222222222222222', percent: 30 },
    ])
    expect(parseFlashbotsMevRefundsFromStatsigValue(json)).toEqual([
      { address: '0x1111111111111111111111111111111111111111', percent: 40 },
      { address: '0x2222222222222222222222222222222222222222', percent: 30 },
    ])
  })

  it('should accept pre-parsed array (Statsig object)', () => {
    const arr = [
      { address: '0x1111111111111111111111111111111111111111', percent: 25 },
      { address: '0x2222222222222222222222222222222222222222', percent: 25 },
    ]
    expect(parseFlashbotsMevRefundsFromStatsigValue(arr)).toEqual(arr)
  })

  it('should return undefined when sum is not strictly below 100', () => {
    const json = JSON.stringify([
      { address: '0x1111111111111111111111111111111111111111', percent: 60 },
      { address: '0x2222222222222222222222222222222222222222', percent: 40 },
    ])
    expect(parseFlashbotsMevRefundsFromStatsigValue(json)).toBeUndefined()
  })

  it('should return undefined for invalid JSON', () => {
    expect(parseFlashbotsMevRefundsFromStatsigValue('{not json')).toBeUndefined()
  })
})
