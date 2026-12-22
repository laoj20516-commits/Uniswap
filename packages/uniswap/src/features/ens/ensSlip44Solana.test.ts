import { ensResolved501BytesHexToSolanaBase58 } from 'uniswap/src/features/ens/ensSlip44Solana'

describe('ensResolved501BytesHexToSolanaBase58', () => {
  it('should encode 32 zero bytes to base58 (all-zero ed25519 pubkey)', () => {
    const hex = `0x${'00'.repeat(32)}`
    // Standard base58 (Bitcoin alphabet): 32 zero bytes → 32×'1' prefix in encoding output.
    expect(ensResolved501BytesHexToSolanaBase58(hex)).toBe('11111111111111111111111111111111')
  })

  it('should return null for wrong length', () => {
    expect(ensResolved501BytesHexToSolanaBase58(`0x${'00'.repeat(31)}`)).toBeNull()
    expect(ensResolved501BytesHexToSolanaBase58(`0x${'00'.repeat(33)}`)).toBeNull()
  })

  it('should return null for empty', () => {
    expect(ensResolved501BytesHexToSolanaBase58('')).toBeNull()
    expect(ensResolved501BytesHexToSolanaBase58('0x')).toBeNull()
  })
})
