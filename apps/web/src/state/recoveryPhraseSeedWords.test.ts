import {
  coalesceRecoveryPhraseExport,
  parseRecoveryPhraseWords,
} from 'state/recoveryPhraseSeedWords'

describe('parseRecoveryPhraseWords', () => {
  it('should return 12 words for a valid Anvil-style mnemonic', () => {
    const phrase = 'test test test test test test test test test test test junk'
    expect(parseRecoveryPhraseWords(phrase)).toEqual(phrase.split(' '))
  })

  it('should return undefined for empty string so Reveal does not show with blank slots', () => {
    expect(parseRecoveryPhraseWords('')).toBeUndefined()
    expect(parseRecoveryPhraseWords('   ')).toBeUndefined()
  })

  it('should return undefined when word count is not 12 or 24', () => {
    expect(parseRecoveryPhraseWords('one two three')).toBeUndefined()
  })

  it('should collapse whitespace and reject undefined without clearing callers', () => {
    expect(parseRecoveryPhraseWords(undefined)).toBeUndefined()
    expect(
      parseRecoveryPhraseWords('  alpha  beta   gamma delta epsilon zeta eta theta iota kappa lambda mu  '),
    ).toHaveLength(12)
  })
})

describe('coalesceRecoveryPhraseExport', () => {
  it('should share one in-flight promise across concurrent callers', async () => {
    let runs = 0
    const run = (): Promise<string | undefined> => {
      runs += 1
      return Promise.resolve('test test test test test test test test test test test junk')
    }

    const [a, b] = await Promise.all([
      coalesceRecoveryPhraseExport(run),
      coalesceRecoveryPhraseExport(run),
    ])

    expect(runs).toBe(1)
    expect(a).toBe(b)
    expect(parseRecoveryPhraseWords(a ?? undefined)).toHaveLength(12)
  })
})
