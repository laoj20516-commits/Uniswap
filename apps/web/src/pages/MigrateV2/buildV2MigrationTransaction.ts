import type { BigNumberish } from '@ethersproject/bignumber'
import type { TransactionResponse } from '@ethersproject/providers'
import type { IV3Migrator, V3Migrator } from 'uniswap/src/abis/types/v3/v3-periphery/artifacts/contracts/V3Migrator'
import { calculateGasMargin } from 'utils/calculateGasMargin'

type V2MigrationPermitSignature = {
  v: BigNumberish
  r: string
  s: string
  deadline: BigNumberish
}

type BuildV2MigrationPrecallDataArgs = {
  migratorInterface: V3Migrator['interface']
  pairAddress: string
  liquidityToMigrateHex: string
  deadline: BigNumberish
  signatureData?: V2MigrationPermitSignature | null
  noLiquidity: boolean
  token0Address: string
  token1Address: string
  feeAmount: number
  sqrtPriceHex: string
}

type BuildV2MigrateParamsArgs = {
  pairAddress: string
  liquidityToMigrateHex: string
  percentageToMigrate: number
  token0Address: string
  token1Address: string
  feeAmount: number
  tickLower: number
  tickUpper: number
  amount0MinHex: string
  amount1MinHex: string
  recipient: string
  deadline: BigNumberish
  refundAsETH?: boolean
}

/** Precall steps (permit / pool init) require multicall; migrate-only does not. */
export function shouldUseMulticallForV2Migration(precallData: readonly string[]): boolean {
  return precallData.length > 0
}

export function buildV2MigrationPrecallData({
  migratorInterface,
  pairAddress,
  liquidityToMigrateHex,
  deadline,
  signatureData,
  noLiquidity,
  token0Address,
  token1Address,
  feeAmount,
  sqrtPriceHex,
}: BuildV2MigrationPrecallDataArgs): string[] {
  const data: string[] = []

  if (signatureData) {
    data.push(
      migratorInterface.encodeFunctionData('selfPermit', [
        pairAddress,
        liquidityToMigrateHex,
        deadline,
        signatureData.v,
        signatureData.r,
        signatureData.s,
      ]),
    )
  }

  if (noLiquidity) {
    data.push(
      migratorInterface.encodeFunctionData('createAndInitializePoolIfNecessary', [
        token0Address,
        token1Address,
        feeAmount,
        sqrtPriceHex,
      ]),
    )
  }

  return data
}

export function buildV2MigrateParams({
  pairAddress,
  liquidityToMigrateHex,
  percentageToMigrate,
  token0Address,
  token1Address,
  feeAmount,
  tickLower,
  tickUpper,
  amount0MinHex,
  amount1MinHex,
  recipient,
  deadline,
  refundAsETH = true,
}: BuildV2MigrateParamsArgs): IV3Migrator.MigrateParamsStruct {
  return {
    pair: pairAddress,
    liquidityToMigrate: liquidityToMigrateHex,
    percentageToMigrate,
    token0: token0Address,
    token1: token1Address,
    fee: feeAmount,
    tickLower,
    tickUpper,
    amount0Min: amount0MinHex,
    amount1Min: amount1MinHex,
    recipient,
    deadline,
    refundAsETH,
  }
}

export function buildV2MigrationMulticallData(
  precallData: readonly string[],
  migratorInterface: V3Migrator['interface'],
  migrateParams: IV3Migrator.MigrateParamsStruct,
): string[] {
  return [
    ...precallData,
    migratorInterface.encodeFunctionData('migrate', [migrateParams]),
  ]
}

/**
 * Submits V2→V3 migration: direct `migrate` when no precalls (saves multicall overhead), else `multicall`.
 */
export async function submitV2MigrationTransaction(
  migrator: V3Migrator,
  precallData: readonly string[],
  migrateParams: IV3Migrator.MigrateParamsStruct,
): Promise<TransactionResponse> {
  if (!shouldUseMulticallForV2Migration(precallData)) {
    const gasEstimate = await migrator.estimateGas.migrate(migrateParams)
    return migrator.migrate(migrateParams, { gasLimit: calculateGasMargin(gasEstimate) })
  }

  const data = buildV2MigrationMulticallData(precallData, migrator.interface, migrateParams)
  const gasEstimate = await migrator.estimateGas.multicall(data)
  return migrator.multicall(data, { gasLimit: calculateGasMargin(gasEstimate) })
}
