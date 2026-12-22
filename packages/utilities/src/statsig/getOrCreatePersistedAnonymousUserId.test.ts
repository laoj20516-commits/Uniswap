import { getOrCreatePersistedAnonymousUserId } from 'utilities/src/statsig/getOrCreatePersistedAnonymousUserId'

const STORAGE_KEY = 'uniswap_interface_anonymous_user_id_v1'

describe('getOrCreatePersistedAnonymousUserId', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('creates and persists a new id when missing', () => {
    const a = getOrCreatePersistedAnonymousUserId()
    expect(a.length).toBeGreaterThanOrEqual(8)
    expect(localStorage.getItem(STORAGE_KEY)).toBe(a)
  })

  it('returns the same id on subsequent calls', () => {
    const a = getOrCreatePersistedAnonymousUserId()
    const b = getOrCreatePersistedAnonymousUserId()
    expect(b).toBe(a)
  })

  it('reuses stored value if present', () => {
    localStorage.setItem(STORAGE_KEY, 'preexisting-id-test')
    expect(getOrCreatePersistedAnonymousUserId()).toBe('preexisting-id-test')
  })
})
