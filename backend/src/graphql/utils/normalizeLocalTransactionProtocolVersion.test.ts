import { describe, expect, it } from '@jest/globals'
import {
  dedupeLocalTransactionsByHash,
  normalizeLocalTransactionProtocolVersion,
} from './normalizeLocalTransactionProtocolVersion.js'

describe('normalizeLocalTransactionProtocolVersion', () => {
  it('should normalize common protocolVersion labels', () => {
    expect(normalizeLocalTransactionProtocolVersion({ protocolVersion: 'V3' })).toBe('V3')
    expect(normalizeLocalTransactionProtocolVersion({ version: 'v2' })).toBe('V2')
    expect(normalizeLocalTransactionProtocolVersion({ protocol: 'UNISWAP_V4' })).toBe('V4')
  })

  it('should return null for unversioned swap rows', () => {
    expect(normalizeLocalTransactionProtocolVersion({ type: 'SWAP' })).toBeNull()
  })

  it('should dedupe duplicate hashes to a single canonical version', () => {
    const deduped = dedupeLocalTransactionsByHash([
      { hash: '0xabc', protocolVersion: 'V2', type: 'SWAP' },
      { hash: '0xabc', protocolVersion: 'V3', type: 'SWAP' },
      { hash: '0xdef', protocolVersion: 'V4', type: 'SWAP' },
    ])

    expect(deduped).toHaveLength(2)
    expect(deduped.find((tx) => tx.hash === '0xabc')?.protocolVersion).toBe('V3')
  })
})
