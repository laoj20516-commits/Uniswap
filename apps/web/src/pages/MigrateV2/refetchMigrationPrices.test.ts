import { refetchMigrationPrices } from 'pages/MigrateV2/refetchMigrationPrices'

describe('refetchMigrationPrices', () => {
  it('should refetch v3 pool batch and v2 reserves together', () => {
    const refetchPools = jest.fn()
    const refetchV2Reserves = jest.fn()

    refetchMigrationPrices(refetchPools, refetchV2Reserves)

    expect(refetchPools).toHaveBeenCalledTimes(1)
    expect(refetchV2Reserves).toHaveBeenCalledTimes(1)
  })
})
