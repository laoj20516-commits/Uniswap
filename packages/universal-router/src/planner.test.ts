import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { defaultAbiCoder } from '@laotl5342/ethers-lib-utils'
import fs from 'node:fs'
import { CommandType, createCommand, RoutePlanner } from './planner.js'
import { getUrSyncTrackFilePath, resetUrSyncTrackCacheForTests, swapUsesMinHopPriceX36 } from './ur-sync-track.js'

describe('RoutePlanner swap ABI (mainnet UniversalRouterV2)', () => {
  it('encodes V2 exact-in with 5 parameters', () => {
    const planner = new RoutePlanner()
    planner.addCommand(CommandType.V2_SWAP_EXACT_IN, [
      '0x0000000000000000000000000000000000000001',
      '1000',
      '0',
      ['0x0000000000000000000000000000000000000002', '0x0000000000000000000000000000000000000003'],
      true,
    ])
    const decoded = defaultAbiCoder.decode(['address', 'uint256', 'uint256', 'address[]', 'bool'], planner.inputs[0])
    expect(decoded).toHaveLength(5)
  })

  it('createCommand encodes 5 fields for V3_SWAP_EXACT_OUT', () => {
    const { encodedInput } = createCommand(CommandType.V3_SWAP_EXACT_OUT, [
      '0x0000000000000000000000000000000000000001',
      '200',
      '300',
      '0x',
      false,
    ])
    const decoded = defaultAbiCoder.decode(['address', 'uint256', 'uint256', 'bytes', 'bool'], encodedInput)
    expect(decoded).toHaveLength(5)
  })

  describe('upstream track (6-field swap ABI)', () => {
    const trackPath = getUrSyncTrackFilePath()
    let previous: string | null = null
    let hadFile = false

    beforeEach(() => {
      hadFile = fs.existsSync(trackPath)
      previous = hadFile ? fs.readFileSync(trackPath, 'utf8') : null
      fs.writeFileSync(trackPath, `${JSON.stringify({ track: 'upstream', swapFieldCount: 6 }, null, 2)}\n`, 'utf8')
      resetUrSyncTrackCacheForTests()
    })

    afterEach(() => {
      resetUrSyncTrackCacheForTests()
      if (hadFile && previous) {
        fs.writeFileSync(trackPath, previous, 'utf8')
      } else if (!hadFile && fs.existsSync(trackPath)) {
        fs.unlinkSync(trackPath)
      }
    })

    it('encodes V2 exact-in with 6 parameters when version is omitted', () => {
      expect(swapUsesMinHopPriceX36(undefined)).toBe(true)
      const planner = new RoutePlanner()
      planner.addCommand(CommandType.V2_SWAP_EXACT_IN, [
        '0x0000000000000000000000000000000000000001',
        '1',
        '0',
        ['0x0000000000000000000000000000000000000002'],
        true,
      ])
      const decoded = defaultAbiCoder.decode(
        ['address', 'uint256', 'uint256', 'address[]', 'bool', 'uint256[]'],
        planner.inputs[0]
      )
      expect(decoded).toHaveLength(6)
      expect((decoded[5] as readonly unknown[]).length).toBe(0)
    })
  })

  it('uses 5-field ABI when universalRouterVersion is 2.0', () => {
    const planner = new RoutePlanner({ universalRouterVersion: '2.0' })
    planner.addCommand(CommandType.V2_SWAP_EXACT_IN, [
      '0x0000000000000000000000000000000000000001',
      '1',
      '0',
      ['0x0000000000000000000000000000000000000002'],
      true,
    ])
    expect(() =>
      defaultAbiCoder.decode(['address', 'uint256', 'uint256', 'address[]', 'bool', 'uint256[]'], planner.inputs[0])
    ).toThrow()
  })

  it('uses 6-field ABI when universalRouterVersion is 2.2.0', () => {
    expect(swapUsesMinHopPriceX36('2.2.0')).toBe(true)
    const planner = new RoutePlanner({ universalRouterVersion: '2.2.0' })
    planner.addCommand(CommandType.V3_SWAP_EXACT_IN, [
      '0x0000000000000000000000000000000000000001',
      100,
      200,
      '0x',
      true,
    ])
    const decoded = defaultAbiCoder.decode(
      ['address', 'uint256', 'uint256', 'bytes', 'bool', 'uint256[]'],
      planner.inputs[0]
    )
    expect(decoded).toHaveLength(6)
  })
})

describe('UNWRAP_WETH_EXACT and ACROSS_V4_DEPOSIT_V3', () => {
  const ACROSS_STRUCT =
    '(address depositor,address recipient,address inputToken,address outputToken,uint256 inputAmount,uint256 outputAmount,uint256 destinationChainId,address exclusiveRelayer,uint32 quoteTimestamp,uint32 fillDeadline,uint32 exclusivityDeadline,bytes message,bool useNative)'

  it('should encode UNWRAP_WETH_EXACT as address + uint256', () => {
    const planner = new RoutePlanner({ universalRouterVersion: '2.0' })
    planner.addCommand(CommandType.UNWRAP_WETH_EXACT, [
      '0x0000000000000000000000000000000000000001',
      '1000',
    ])
    expect(planner.commands).toBe('0x0f')
    const decoded = defaultAbiCoder.decode(['address', 'uint256'], planner.inputs[0])
    expect(decoded[0]).toBe('0x0000000000000000000000000000000000000001')
    expect(decoded[1].toString()).toBe('1000')
  })

  it('should encode ACROSS_V4_DEPOSIT_V3 as a single tuple via addAcrossBridge', () => {
    const planner = new RoutePlanner({ universalRouterVersion: '2.0' })
    const params = {
      depositor: '0x0000000000000000000000000000000000000001',
      recipient: '0x0000000000000000000000000000000000000002',
      inputToken: '0x0000000000000000000000000000000000000003',
      outputToken: '0x0000000000000000000000000000000000000004',
      inputAmount: '1000',
      outputAmount: '900',
      destinationChainId: 10,
      exclusiveRelayer: '0x0000000000000000000000000000000000000000',
      quoteTimestamp: 1,
      fillDeadline: 2,
      exclusivityDeadline: 0,
      message: '0x',
      useNative: false,
    }
    planner.addAcrossBridge(params)
    expect(planner.commands).toBe('0x40')
    const [tuple] = defaultAbiCoder.decode([ACROSS_STRUCT], planner.inputs[0])
    expect(tuple.depositor).toBe(params.depositor)
    expect(tuple.recipient).toBe(params.recipient)
    expect(tuple.inputAmount.toString()).toBe('1000')
    expect(tuple.destinationChainId.toString()).toBe('10')
    expect(tuple.useNative).toBe(false)
  })

  it('should reject flat 13-arg Across encoding (tuple required)', () => {
    expect(() =>
      createCommand(
        CommandType.ACROSS_V4_DEPOSIT_V3,
        [
          '0x0000000000000000000000000000000000000001',
          '0x0000000000000000000000000000000000000002',
          '0x0000000000000000000000000000000000000003',
          '0x0000000000000000000000000000000000000004',
          '1000',
          '900',
          10,
          '0x0000000000000000000000000000000000000000',
          1,
          2,
          0,
          '0x',
          false,
        ],
        { universalRouterVersion: '2.0' }
      )
    ).toThrow()
  })
})
