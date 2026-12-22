import { defaultAbiCoder } from '@laotl5342/ethers-lib-utils'
import type { BigNumberish } from 'ethers'
import type { UniversalRouterVersion } from './deploy-addresses.js'
import { swapUsesMinHopPriceX36 } from './ur-sync-track.js'

/**
 * CommandTypes
 * @description Flags that modify a command's execution
 * @enum {number}
 * @see Uniswap/universal-router Commands.sol + universal-router-sdk routerCommands.ts
 */
export enum CommandType {
  V3_SWAP_EXACT_IN = 0x00,
  V3_SWAP_EXACT_OUT = 0x01,
  PERMIT2_TRANSFER_FROM = 0x02,
  PERMIT2_PERMIT_BATCH = 0x03,
  SWEEP = 0x04,
  TRANSFER = 0x05,
  PAY_PORTION = 0x06,
  /** Mainnet UR only; SDK maps to PAY_PORTION when parsing legacy calldata. */
  PAY_PORTION_FULL_PRECISION = 0x07,

  V2_SWAP_EXACT_IN = 0x08,
  V2_SWAP_EXACT_OUT = 0x09,
  PERMIT2_PERMIT = 0x0a,
  WRAP_ETH = 0x0b,
  UNWRAP_WETH = 0x0c,
  PERMIT2_TRANSFER_FROM_BATCH = 0x0d,
  BALANCE_CHECK_ERC20 = 0x0e,
  /** Exact unwrap amount (UR Commands.sol / official test planner). */
  UNWRAP_WETH_EXACT = 0x0f,

  V4_SWAP = 0x10,
  V3_POSITION_MANAGER_PERMIT = 0x11,
  V3_POSITION_MANAGER_CALL = 0x12,
  V4_INITIALIZE_POOL = 0x13,
  V4_POSITION_MANAGER_CALL = 0x14,

  EXECUTE_SUB_PLAN = 0x21,

  /** Across Protocol V3 SpokePool deposit (0x40–0x5f third-party range). */
  ACROSS_V4_DEPOSIT_V3 = 0x40,
}

/**
 * Parameters for Across V4 Deposit V3 — matches `AcrossV4DepositV3Params` in IUniversalRouter.sol
 * and @uniswap/universal-router-sdk entities/actions/across.
 */
export type AcrossV4DepositV3Params = {
  depositor: string
  recipient: string
  inputToken: string
  outputToken: string
  inputAmount: BigNumberish
  outputAmount: BigNumberish
  destinationChainId: BigNumberish
  exclusiveRelayer: string
  quoteTimestamp: number
  fillDeadline: number
  exclusivityDeadline: number
  message: string
  useNative: boolean
}

const ALLOW_REVERT_FLAG = 0x80

const REVERTIBLE_COMMANDS = new Set<CommandType>([
  CommandType.EXECUTE_SUB_PLAN,
  CommandType.PERMIT2_PERMIT,
  CommandType.PERMIT2_PERMIT_BATCH,
])

const PERMIT_STRUCT =
  '((address token,uint160 amount,uint48 expiration,uint48 nonce) details, address spender, uint256 sigDeadline)'

const POOL_KEY_STRUCT = '(address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks)'

const PERMIT_BATCH_STRUCT =
  '((address token,uint160 amount,uint48 expiration,uint48 nonce)[] details, address spender, uint256 sigDeadline)'

const PERMIT2_TRANSFER_FROM_STRUCT = '(address from,address to,uint160 amount,address token)'
const PERMIT2_TRANSFER_FROM_BATCH_STRUCT = PERMIT2_TRANSFER_FROM_STRUCT + '[]'

// Must be encoded as a SINGLE tuple: ChainedActions decodes with
// `abi.decode(input, (AcrossV4DepositV3Params))`. Flat 13-value encoding does not decode.
const ACROSS_V4_DEPOSIT_V3_STRUCT =
  '(address depositor,address recipient,address inputToken,address outputToken,uint256 inputAmount,uint256 outputAmount,uint256 destinationChainId,address exclusiveRelayer,uint32 quoteTimestamp,uint32 fillDeadline,uint32 exclusivityDeadline,bytes message,bool useNative)'

export const ABI_DEFINITION: { [key in CommandType]: string[] } = {
  // Batch Reverts
  [CommandType.EXECUTE_SUB_PLAN]: ['bytes', 'bytes[]'],

  // Permit2 Actions
  [CommandType.PERMIT2_PERMIT]: [PERMIT_STRUCT, 'bytes'],
  [CommandType.PERMIT2_PERMIT_BATCH]: [PERMIT_BATCH_STRUCT, 'bytes'],
  [CommandType.PERMIT2_TRANSFER_FROM]: ['address', 'address', 'uint160'],
  [CommandType.PERMIT2_TRANSFER_FROM_BATCH]: [PERMIT2_TRANSFER_FROM_BATCH_STRUCT],

  // Uniswap Actions
  [CommandType.V3_SWAP_EXACT_IN]: ['address', 'uint256', 'uint256', 'bytes', 'bool'],
  [CommandType.V3_SWAP_EXACT_OUT]: ['address', 'uint256', 'uint256', 'bytes', 'bool'],
  [CommandType.V2_SWAP_EXACT_IN]: ['address', 'uint256', 'uint256', 'address[]', 'bool'],
  [CommandType.V2_SWAP_EXACT_OUT]: ['address', 'uint256', 'uint256', 'address[]', 'bool'],

  // Token Actions and Checks
  [CommandType.WRAP_ETH]: ['address', 'uint256'],
  [CommandType.UNWRAP_WETH]: ['address', 'uint256'],
  [CommandType.UNWRAP_WETH_EXACT]: ['address', 'uint256'],
  [CommandType.SWEEP]: ['address', 'address', 'uint256'],
  [CommandType.TRANSFER]: ['address', 'address', 'uint256'],
  [CommandType.PAY_PORTION]: ['address', 'address', 'uint256'],
  [CommandType.PAY_PORTION_FULL_PRECISION]: ['address', 'address', 'uint256'],
  [CommandType.BALANCE_CHECK_ERC20]: ['address', 'address', 'uint256'],

  [CommandType.V4_SWAP]: ['bytes', 'bytes[]'],
  [CommandType.V3_POSITION_MANAGER_PERMIT]: ['bytes'],
  [CommandType.V3_POSITION_MANAGER_CALL]: ['bytes'],
  [CommandType.V4_INITIALIZE_POOL]: [POOL_KEY_STRUCT, 'uint160'],
  [CommandType.V4_POSITION_MANAGER_CALL]: ['bytes'],

  // 3rd party integrations
  [CommandType.ACROSS_V4_DEPOSIT_V3]: [ACROSS_V4_DEPOSIT_V3_STRUCT],
}

const SWAP_COMMANDS = new Set<CommandType>([
  CommandType.V3_SWAP_EXACT_IN,
  CommandType.V3_SWAP_EXACT_OUT,
  CommandType.V2_SWAP_EXACT_IN,
  CommandType.V2_SWAP_EXACT_OUT,
])

export type RoutePlannerOptions = {
  universalRouterVersion?: UniversalRouterVersion
}

export class RoutePlanner {
  commands: string
  inputs: string[]
  private readonly universalRouterVersion?: UniversalRouterVersion

  constructor(options?: RoutePlannerOptions) {
    this.universalRouterVersion = options?.universalRouterVersion
    this.commands = '0x'
    this.inputs = []
  }

  addSubPlan(subplan: RoutePlanner): void {
    this.addCommand(CommandType.EXECUTE_SUB_PLAN, [subplan.commands, subplan.inputs], true)
  }

  addCommand(type: CommandType, parameters: any[], allowRevert = false): void {
    let command = createCommand(type, parameters, {
      universalRouterVersion: this.universalRouterVersion,
    })
    this.inputs.push(command.encodedInput)
    if (allowRevert) {
      if (!REVERTIBLE_COMMANDS.has(command.type)) {
        throw new Error(`command type: ${command.type} cannot be allowed to revert`)
      }
      command.type = command.type | ALLOW_REVERT_FLAG
    }

    this.commands = this.commands.concat(command.type.toString(16).padStart(2, '0'))
  }

  /**
   * Add Across bridge deposit (matches universal-router-sdk RoutePlanner.addAcrossBridge).
   * Encodes one offset-prefixed tuple for `abi.decode(input, (AcrossV4DepositV3Params))`.
   */
  addAcrossBridge(params: AcrossV4DepositV3Params): this {
    this.addCommand(CommandType.ACROSS_V4_DEPOSIT_V3, [
      [
        params.depositor,
        params.recipient,
        params.inputToken,
        params.outputToken,
        params.inputAmount,
        params.outputAmount,
        params.destinationChainId,
        params.exclusiveRelayer,
        params.quoteTimestamp,
        params.fillDeadline,
        params.exclusivityDeadline,
        params.message,
        params.useNative,
      ],
    ])
    return this
  }
}

export type RouterCommand = {
  type: CommandType
  encodedInput: string
}

/** Append trailing `uint256[]` min-hop prices when upstream UR expects 6-field swap ABI. */
export function normalizeSwapParameters(
  type: CommandType,
  parameters: readonly unknown[],
  options?: RoutePlannerOptions
): { types: string[]; params: unknown[] } {
  const types = [...ABI_DEFINITION[type]]
  const params = [...parameters]
  if (SWAP_COMMANDS.has(type) && swapUsesMinHopPriceX36(options?.universalRouterVersion)) {
    types.push('uint256[]')
    params.push([])
  }
  return { types, params }
}

export function createCommand(type: CommandType, parameters: any[], options?: RoutePlannerOptions): RouterCommand {
  if (
    type === CommandType.V3_POSITION_MANAGER_CALL ||
    type === CommandType.V3_POSITION_MANAGER_PERMIT ||
    type === CommandType.V4_POSITION_MANAGER_CALL
  ) {
    return { type, encodedInput: parameters[0] }
  }
  const { types, params } = normalizeSwapParameters(type, parameters, options)
  const encodedInput = defaultAbiCoder.encode(types, params)
  return { type, encodedInput }
}
