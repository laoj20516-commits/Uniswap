import { createMigrate } from 'redux-persist'
import { migration1 } from 'state/migrations/1'
import { migration10 } from 'state/migrations/10'
import { migration11 } from 'state/migrations/11'
import { migration12 } from 'state/migrations/12'
import { migration13 } from 'state/migrations/13'
import { migration14 } from 'state/migrations/14'
import { migration15 } from 'state/migrations/15'
import { migration16 } from 'state/migrations/16'
import { migration17 } from 'state/migrations/17'
import { migration18 } from 'state/migrations/18'
import { migration19 } from 'state/migrations/19'
import { migration2 } from 'state/migrations/2'
import { migration20 } from 'state/migrations/20'
import { migration21 } from 'state/migrations/21'
import { migration22 } from 'state/migrations/22'
import { migration23 } from 'state/migrations/23'
import { migration24 } from 'state/migrations/24'
import { migration25 } from 'state/migrations/25'
import { migration3 } from 'state/migrations/3'
import { migration4 } from 'state/migrations/4'
import { migration5 } from 'state/migrations/5'
import { migration6 } from 'state/migrations/6'
import { migration7 } from 'state/migrations/7'
import { migration8 } from 'state/migrations/8'
import { migration9 } from 'state/migrations/9'
import {
  TransactionSettingKey,
  initialTransactionSettingsState,
} from 'uniswap/src/features/transactions/components/settings/slice'
import { initialSwapSettingsState } from 'uniswap/src/features/transactions/swap/contexts/slice'

const previousState = {
  _persist: {
    version: 24,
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
    11: migration11,
    12: migration12,
    13: migration13,
    14: migration14,
    15: migration15,
    16: migration16,
    17: migration17,
    18: migration18,
    19: migration19,
    20: migration20,
    21: migration21,
    22: migration22,
    23: migration23,
    24: migration24,
    25: migration25,
  },
  { debug: false },
)

const expectedTransactionSettingsByKey = {
  [TransactionSettingKey.Swap]: initialTransactionSettingsState,
  [TransactionSettingKey.LP]: initialTransactionSettingsState,
}

describe('migration to v25', () => {
  it('should add swapSettings with initial state if it does not exist', async () => {
    const result: any = await migrator(previousState, 25)
    expect(result.swapSettings).toEqual(initialSwapSettingsState)
  })

  it('should add transactionSettings with initial state if it does not exist', async () => {
    const result: any = await migrator(previousState, 25)
    expect(result.transactionSettings).toEqual(expectedTransactionSettingsByKey)
  })

  it('should add delegation with initial state if it does not exist', async () => {
    const result: any = await migrator(previousState, 25)
    expect(result.delegation).toEqual({ delegations: {}, activeChainId: undefined })
  })

  it('should add application with initial state if it does not exist', async () => {
    const result: any = await migrator(previousState, 25)
    expect(result.application).toEqual({ chainId: null, openModal: null, suppressedPopups: [] })
  })

  it('should add wallets with initial state if it does not exist', async () => {
    const result: any = await migrator(previousState, 25)
    expect(result.wallets).toEqual({ connectedWallets: [], switchingChain: false })
  })

  it('should preserve existing swapSettings if already set', async () => {
    const existingSwapSettings = { filteredChainIds: { INPUT: 1, OUTPUT: 137 } }
    const stateWithSwapSettings = { ...previousState, swapSettings: existingSwapSettings }
    const result: any = await migrator(stateWithSwapSettings, 25)
    expect(result.swapSettings).toEqual(existingSwapSettings)
  })

  it('should preserve existing application if already set', async () => {
    const existingApplication = { chainId: 1, openModal: 'WALLET', suppressedPopups: ['test'] }
    const stateWithApplication = { ...previousState, application: existingApplication }
    const result: any = await migrator(stateWithApplication, 25)
    expect(result.application).toEqual(existingApplication)
  })

  it('should not modify other properties in the state', async () => {
    const stateWithOtherProperties = { ...previousState, someOtherProperty: 'test value' }
    const result: any = await migrator(stateWithOtherProperties, 25)
    expect(result.someOtherProperty).toEqual('test value')
  })

  it('should update the persist version to 25', async () => {
    const result: any = await migrator(previousState, 25)
    expect(result._persist.version).toEqual(25)
  })

  it('should return undefined when state is undefined', async () => {
    const result = await migrator(undefined, 25)
    expect(result).toBeUndefined()
  })
})
