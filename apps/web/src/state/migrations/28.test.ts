import { createMigrate } from 'redux-persist'
import { migration27 } from 'state/migrations/27'
import { migration28 } from 'state/migrations/28'

const previousState = {
  _persist: { version: 27, rehydrated: true },
  lists: {
    byUrl: {
      '/api/lists/default': {
        current: { name: 'test', version: { major: 1, minor: 0, patch: 0 }, tokens: [] },
        pendingUpdate: null,
        loadingRequestId: null,
        error: null,
      },
    },
  },
  user: {},
}

const migrator = createMigrate({ 27: migration27, 28: migration28 }, { debug: false })

describe('migration to v28', () => {
  it('should remove lists from persisted state', async () => {
    const result: any = await migrator(previousState, 28)
    expect(result._persist.version).toEqual(28)
    expect(result.lists).toBeUndefined()
    expect(result.user).toEqual({})
  })

  it('should handle state without lists', async () => {
    const stateWithoutLists = {
      _persist: { version: 27, rehydrated: true },
      user: {},
    }
    const result: any = await migrator(stateWithoutLists, 28)
    expect(result._persist.version).toEqual(28)
    expect(result.lists).toBeUndefined()
  })

  it('should return state when state is undefined', async () => {
    const result = await migrator(undefined, 28)
    expect(result).toBeUndefined()
  })
})
