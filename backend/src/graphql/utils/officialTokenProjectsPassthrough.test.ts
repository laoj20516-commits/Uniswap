import { describe, expect, it } from '@jest/globals'
import {
  isOfficialTokenProjectsUpstream,
  isOfficialUpstreamFeeData,
  isOfficialUpstreamProtectionInfo,
  markOfficialTokenProjectsUpstream,
  officialUpstreamHasField,
} from './officialTokenProjectsPassthrough.js'

describe('officialTokenProjectsPassthrough', () => {
  it('should mark projects and nested tokens without enumerable marker field', () => {
    const projects = [
      {
        id: 'p1',
        tokens: [{ id: 't1', standard: 'NATIVE', feeData: null, protectionInfo: null }],
      },
    ]
    markOfficialTokenProjectsUpstream(projects)
    expect('_officialTokenProjectsUpstream' in (projects[0] as object)).toBe(false)
    expect(isOfficialTokenProjectsUpstream(projects[0])).toBe(true)
    expect(isOfficialTokenProjectsUpstream(projects[0]?.tokens?.[0])).toBe(true)
  })

  it('officialUpstreamHasField should treat explicit null as set', () => {
    const token = { feeData: null }
    expect(officialUpstreamHasField(token, 'feeData')).toBe(true)
    expect(officialUpstreamHasField(token, 'protectionInfo')).toBe(false)
  })

  it('should mark nested feeData and protectionInfo objects', () => {
    const feeData = { buyFeeBps: null, sellFeeBps: null }
    const blockaidFees = { buy: 0, sell: null, transfer: 0 }
    const protectionInfo = { result: 'BENIGN', blockaidFees }
    const projects = [
      {
        id: 'p1',
        tokens: [{ id: 't1', feeData, protectionInfo }],
      },
    ]
    markOfficialTokenProjectsUpstream(projects)
    expect(isOfficialUpstreamFeeData(feeData)).toBe(true)
    expect(isOfficialUpstreamProtectionInfo(protectionInfo)).toBe(true)
  })
})
