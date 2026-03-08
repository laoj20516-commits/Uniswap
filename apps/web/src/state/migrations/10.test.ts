import { createMigrate } from 'redux-persist'
import { migration1 } from 'state/migrations/1'
import { migration2 } from 'state/migrations/2'
import { migration3 } from 'state/migrations/3'
import { migration4 } from 'state/migrations/4'
import { migration5 } from 'state/migrations/5'
import { migration6 } from 'state/migrations/6'
import { migration7 } from 'state/migrations/7'
import { migration8 } from 'state/migrations/8'
import { migration9 } from 'state/migrations/9'
import { PersistAppStateV10, migration10 } from 'state/migrations/10'
import { RouterPreference } from 'state/routing/types'
import { SlippageTolerance } from 'state/user/types'

const persistUserState: PersistAppStateV10['user'] = {
  userRouterPreference: RouterPreference.X,
  userLocale: null,
  userHideClosedPositions: false,
  userSlippageTolerance: SlippageTolerance.Auto,
  userSlippageToleranceHasBeenMigratedToAuto: true,
  userDeadline: 1800,
  tokens: {},
  pairs: {},
  timestamp: Date.now(),
}

const previousStateWithDefinedMeta: PersistAppStateV10 = {
  user: {
    recentConnectionMeta: { type: 'Injected' },
    ...persistUserState,
  },
  _persist: {
    version: 9,
    rehydrated: true,
  },
}

const previousStateWithUndefinedMeta: PersistAppStateV10 = {
  user: {
    recentConnectionMeta: undefined,
    ...persistUserState,
  },
  _persist: {
    version: 9,
    rehydrated: true,
  },
}

const previousStateWithoutMetaKey: PersistAppStateV10 = {
  user: { ...persistUserState },
  _persist: {
    version: 9,
    rehydrated: true,
  },
}

const migrator = createMigrate(
  {
    1: migration1,
    2: migration2,
    3: migration3,
    4: migration4,
    5: migration5,
    6: migration6,
    7: migration7,
    8: migration8,
    9: migration9,
    10: migration10,
  },
  { debug: false },
)

describe('migration to v10', () => {
  it('should remove recentConnectionMeta when it has a defined value', async () => {
    const result: any = await migrator(previousStateWithDefinedMeta, 10)
    expect(Object.keys(result.user)).not.toContain('recentConnectionMeta')
    expect(result._persist.version).toEqual(10)
  })

  it('should remove recentConnectionMeta when it is undefined (edge case)', async () => {
    const result: any = await migrator(previousStateWithUndefinedMeta, 10)
    expect(Object.keys(result.user)).not.toContain('recentConnectionMeta')
    expect(result._persist.version).toEqual(10)
  })

  it('should not mutate state when user does not exist', async () => {
    const stateWithoutUser = {
      _persist: { version: 9, rehydrated: true },
    }
    const result: any = await migrator(stateWithoutUser, 10)
    expect(result).toEqual(stateWithoutUser)
  })

  it('should preserve user state when recentConnectionMeta was never present', async () => {
    const result: any = await migrator(previousStateWithoutMetaKey, 10)
    expect(Object.keys(result.user)).not.toContain('recentConnectionMeta')
    expect(result.user).toMatchObject(persistUserState)
    expect(result._persist.version).toEqual(10)
  })

  it('should return undefined when state is undefined', async () => {
    const result = await migrator(undefined, 10)
    expect(result).toBeUndefined()
  })
})
