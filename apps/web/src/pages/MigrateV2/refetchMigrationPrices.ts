export function refetchMigrationPrices(
  refetchPools: () => void,
  refetchV2Reserves: () => void,
): void {
  refetchPools()
  refetchV2Reserves()
}
