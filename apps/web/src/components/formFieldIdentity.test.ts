import {
  DEFAULT_PERCENT_FIELD_ID,
  DEFAULT_TOKEN_AMOUNT_FIELD_ID,
  LIMIT_PRICE_FIELD_ID,
  SEND_RECIPIENT_FIELD_ID,
  SWAP_DEADLINE_FIELD_ID,
  resolveFormFieldIdentity,
} from 'components/formFieldIdentity'

describe('resolveFormFieldIdentity', () => {
  it('should re-export every form-field identity constant from the web barrel', () => {
    expect(DEFAULT_TOKEN_AMOUNT_FIELD_ID).toBe('token-amount-input')
    expect(DEFAULT_PERCENT_FIELD_ID).toBe('percent-input')
    expect(LIMIT_PRICE_FIELD_ID).toBe('limit-price-input')
    expect(SEND_RECIPIENT_FIELD_ID).toBe('recipient')
    expect(SWAP_DEADLINE_FIELD_ID).toBe('swap-deadline-input')
  })

  it('should always return non-empty id and name when nothing is provided', () => {
    expect(resolveFormFieldIdentity({})).toEqual({
      id: DEFAULT_TOKEN_AMOUNT_FIELD_ID,
      name: DEFAULT_TOKEN_AMOUNT_FIELD_ID,
    })
  })

  it('should ignore empty-string id/name (Chrome treats them as missing)', () => {
    expect(resolveFormFieldIdentity({ id: '', name: '  ', testId: '' })).toEqual({
      id: DEFAULT_TOKEN_AMOUNT_FIELD_ID,
      name: DEFAULT_TOKEN_AMOUNT_FIELD_ID,
    })
  })

  it('should prefer explicit id then testId then fallback', () => {
    expect(resolveFormFieldIdentity({ id: 'swap-in', testId: 'ignored' }).id).toBe('swap-in')
    expect(resolveFormFieldIdentity({ testId: 'limit-price-input' }).id).toBe('limit-price-input')
    expect(
      resolveFormFieldIdentity({ fallbackId: LIMIT_PRICE_FIELD_ID }).id,
    ).toBe(LIMIT_PRICE_FIELD_ID)
    expect(resolveFormFieldIdentity({ fallbackId: DEFAULT_PERCENT_FIELD_ID }).id).toBe(
      DEFAULT_PERCENT_FIELD_ID,
    )
    expect(resolveFormFieldIdentity({ fallbackId: SWAP_DEADLINE_FIELD_ID }).id).toBe(
      SWAP_DEADLINE_FIELD_ID,
    )
  })

  it('should use id as name when name is omitted', () => {
    expect(resolveFormFieldIdentity({ id: 'currency-input-panel' })).toEqual({
      id: 'currency-input-panel',
      name: 'currency-input-panel',
    })
  })

  it('should resolve Send recipient to production id recipient', () => {
    expect(
      resolveFormFieldIdentity({
        id: SEND_RECIPIENT_FIELD_ID,
        testId: 'select-recipient',
        fallbackId: SEND_RECIPIENT_FIELD_ID,
      }),
    ).toEqual({ id: 'recipient', name: 'recipient' })
  })
})
