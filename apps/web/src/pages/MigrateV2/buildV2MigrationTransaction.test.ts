import V3MigratorJson from '@uniswap/v3-periphery/artifacts/contracts/V3Migrator.sol/V3Migrator.json'
import { Interface } from '@ethersproject/abi'
import { BigNumber } from '@ethersproject/bignumber'
import type { V3Migrator } from 'uniswap/src/abis/types/v3/v3-periphery/artifacts/contracts/V3Migrator'
import {
  buildV2MigrateParams,
  buildV2MigrationMulticallData,
  buildV2MigrationPrecallData,
  shouldUseMulticallForV2Migration,
  submitV2MigrationTransaction,
} from 'pages/MigrateV2/buildV2MigrationTransaction'

const migratorInterface = new Interface(V3MigratorJson.abi) as V3Migrator['interface']

const PAIR = '0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f'
const TOKEN0 = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const TOKEN1 = '0xdAC17F958D2ee523a2206206994597C13D831ec7'
const RECIPIENT = '0x0000000000000000000000000000000000000001'

const baseMigrateParams = buildV2MigrateParams({
  pairAddress: PAIR,
  liquidityToMigrateHex: '0x1',
  percentageToMigrate: 100,
  token0Address: TOKEN0,
  token1Address: TOKEN1,
  feeAmount: 3000,
  tickLower: -887220,
  tickUpper: 887220,
  amount0MinHex: '0x0',
  amount1MinHex: '0x0',
  recipient: RECIPIENT,
  deadline: 1_700_000_000,
})

const basePrecallArgs = {
  migratorInterface,
  pairAddress: PAIR,
  liquidityToMigrateHex: '0x1',
  deadline: 1_700_000_000,
  noLiquidity: false,
  token0Address: TOKEN0,
  token1Address: TOKEN1,
  feeAmount: 3000,
  sqrtPriceHex: '0xabc',
}

describe('buildV2MigrationTransaction', () => {
  it('should not use multicall when there are no precall steps', () => {
    expect(buildV2MigrationPrecallData(basePrecallArgs)).toEqual([])
    expect(shouldUseMulticallForV2Migration([])).toBe(false)
  })

  it('should use multicall when permit signature is present', () => {
    const precallData = buildV2MigrationPrecallData({
      ...basePrecallArgs,
      signatureData: {
        v: 27,
        r: '0x0000000000000000000000000000000000000000000000000000000000000001',
        s: '0x0000000000000000000000000000000000000000000000000000000000000002',
        deadline: basePrecallArgs.deadline,
      },
    })
    expect(precallData).toHaveLength(1)
    expect(shouldUseMulticallForV2Migration(precallData)).toBe(true)
  })

  it('should use multicall when pool must be created', () => {
    const precallData = buildV2MigrationPrecallData({
      ...basePrecallArgs,
      noLiquidity: true,
    })
    expect(precallData).toHaveLength(1)
    expect(shouldUseMulticallForV2Migration(precallData)).toBe(true)
  })

  it('should append migrate calldata after precalls in multicall batch', () => {
    const precallData = buildV2MigrationPrecallData({
      ...basePrecallArgs,
      noLiquidity: true,
    })
    const data = buildV2MigrationMulticallData(precallData, migratorInterface, baseMigrateParams)
    expect(data).toHaveLength(2)
    expect(data[0]).toEqual(precallData[0])
    expect(data[1]).toEqual(
      migratorInterface.encodeFunctionData('migrate', [baseMigrateParams]),
    )
  })

  it('should call migrate directly when there are no precalls', async () => {
    const gasEstimate = BigNumber.from(210_000)
    const response = { hash: '0xhash' } as import('@ethersproject/providers').TransactionResponse
    const migrate = jest.fn().mockResolvedValue(response)
    const migrator = {
      interface: migratorInterface,
      estimateGas: { migrate: jest.fn().mockResolvedValue(gasEstimate), multicall: jest.fn() },
      migrate,
      multicall: jest.fn(),
    } as unknown as V3Migrator

    const result = await submitV2MigrationTransaction(migrator, [], baseMigrateParams)

    expect(result).toBe(response)
    expect(migrator.estimateGas.migrate).toHaveBeenCalledWith(baseMigrateParams)
    expect(migrate).toHaveBeenCalledWith(
      baseMigrateParams,
      expect.objectContaining({ gasLimit: expect.anything() }),
    )
    expect(migrator.multicall).not.toHaveBeenCalled()
  })

  it('should call multicall when precalls are required', async () => {
    const precallData = buildV2MigrationPrecallData({
      ...basePrecallArgs,
      noLiquidity: true,
    })
    const gasEstimate = BigNumber.from(500_000)
    const response = { hash: '0xmulticall' } as import('@ethersproject/providers').TransactionResponse
    const multicall = jest.fn().mockResolvedValue(response)
    const migrator = {
      interface: migratorInterface,
      estimateGas: { migrate: jest.fn(), multicall: jest.fn().mockResolvedValue(gasEstimate) },
      migrate: jest.fn(),
      multicall,
    } as unknown as V3Migrator

    const result = await submitV2MigrationTransaction(migrator, precallData, baseMigrateParams)

    expect(result).toBe(response)
    expect(migrator.estimateGas.multicall).toHaveBeenCalledWith(
      buildV2MigrationMulticallData(precallData, migratorInterface, baseMigrateParams),
    )
    expect(multicall).toHaveBeenCalled()
    expect(migrator.migrate).not.toHaveBeenCalled()
  })
})
