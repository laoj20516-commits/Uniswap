import { describe, expect, it } from '@jest/globals'
import { MulticallExtended } from './multicallExtended'

describe('MulticallExtended', () => {
  it('works with no validation', () => {
    const calldata = MulticallExtended.encodeMulticall('0x01')
    expect(calldata).toBeDefined()
  })

  it('works with deadline as string', () => {
    const calldata = MulticallExtended.encodeMulticall('0x01', '123')
    expect(calldata).toBeDefined()
  })

  it('works with deadline as number', () => {
    const calldata = MulticallExtended.encodeMulticall('0x01', 123)
    expect(calldata).toBeDefined()
  })

  it('works with previous block hash', () => {
    const calldata = MulticallExtended.encodeMulticall(
      '0x01',
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    )
    expect(calldata).toBeDefined()
  })
})
