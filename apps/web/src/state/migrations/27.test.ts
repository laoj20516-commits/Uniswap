import { createMigrate } from 'redux-persist'
import { migration25 } from 'state/migrations/25'
import { migration26 } from 'state/migrations/26'
import { migration27 } from 'state/migrations/27'

const previousState = {
  _persist: { version: 26, rehydrated: true },
  localWebTransactions: {
    [1]: {
      '0xabc': {
        hash: '0xabc',
        from: '0x123',
        status: 'Pending',
        addedTime: Date.now(),
        info: { type: 0, tokenAddress: '0x', spender: '0x', amount: '0' },
      },
      '0xdef': {
        hash: '0xdef',
        from: '0x456',
        status: 'Pending',
        addedTime: Date.now(),
        info: { type: 0, tokenAddress: '0x', spender: '0x', amount: '0' },
      },
    },
    [137]: {
      '0x999': {
        hash: '0x999',
        from: '0x123',
        status: 'Confirmed',
        addedTime: Date.now(),
        confirmedTime: Date.now(),
        info: { type: 0, tokenAddress: '0x', spender: '0x', amount: '0' },
      },
    },
  },
}

const migrator = createMigrate(
  { 25: migration25, 26: migration26, 27: migration27 },
  { debug: false },
)

describe('migration to v27', () => {
  it('should convert chainId->txHash to account->chainId->txHash', async () => {
    const result: any = await migrator(previousState, 27)
    expect(result._persist.version).toEqual(27)

    // 0x123 has txs on chain 1 and 137
    expect(result.localWebTransactions['0x123']).toBeDefined()
    expect(result.localWebTransactions['0x123'][1]['0xabc']).toEqual(
      previousState.localWebTransactions[1]['0xabc'],
    )
    expect(result.localWebTransactions['0x123'][137]['0x999']).toEqual(
      previousState.localWebTransactions[137]['0x999'],
    )

    // 0x456 has tx on chain 1 only
    expect(result.localWebTransactions['0x456']).toBeDefined()
    expect(result.localWebTransactions['0x456'][1]['0xdef']).toEqual(
      previousState.localWebTransactions[1]['0xdef'],
    )
  })

  it('should put txs without from into unknown account', async () => {
    const stateWithoutFrom = {
      _persist: { version: 26, rehydrated: true },
      localWebTransactions: {
        [1]: {
          '0xold': {
            hash: '0xold',
            status: 'Pending',
            addedTime: Date.now(),
            info: { type: 0, tokenAddress: '0x', spender: '0x', amount: '0' },
          },
        },
      },
    }
    const result: any = await migrator(stateWithoutFrom, 27)
    expect(result.localWebTransactions['unknown'][1]['0xold']).toBeDefined()
  })

  it('should handle empty or missing localWebTransactions', async () => {
    const emptyState = {
      _persist: { version: 26, rehydrated: true },
      localWebTransactions: {},
    }
    const result: any = await migrator(emptyState, 27)
    expect(result.localWebTransactions).toEqual({})
    expect(result._persist.version).toEqual(27)
  })

  it('should return undefined when state is undefined', async () => {
    const result = await migrator(undefined, 27)
    expect(result).toBeUndefined()
  })
})
