/**
 * Parse Universal Router execute calldata (5- or 6-field swap inputs).
 * Prefer over @uniswap/universal-router-sdk CommandParser for txs to deployed 0x66a98… (legacy 5-field).
 */
import { Interface, defaultAbiCoder } from '@laotl5342/ethers-lib-utils'
import {
  CommandType as SdkCommandType,
  type Param as SdkParam,
  type UniversalRouterCall as SdkUniversalRouterCall,
  type UniversalRouterCommand as SdkUniversalRouterCommand,
} from '@uniswap/universal-router-sdk'
import type { UniversalRouterVersion } from './deploy-addresses.js'
import { ABI_DEFINITION, CommandType } from './planner.js'
import { swapUsesMinHopPriceX36 } from './ur-sync-track.js'

export {
  UNIVERSAL_ROUTER_EXECUTE_ABI,
  UNIVERSAL_ROUTER_INTERFACE,
  encodeUniversalRouterExecute,
  encodeWeth9Deposit,
  encodeWeth9Withdraw,
} from './contractEncoding.js'

const ALLOW_REVERT_FLAG = 0x80

const SDK_COMMAND_BYTES = new Set<number>(
  Object.values(SdkCommandType).filter((v): v is number => typeof v === 'number')
)

function isSdkCommandType(value: number): value is SdkCommandType {
  return SDK_COMMAND_BYTES.has(value)
}

export type ParsedParam = {
  readonly name: string
  readonly value: unknown
}

export type ParsedUniversalRouterCommand = {
  readonly commandName: string
  readonly commandType: CommandType
  readonly params: readonly ParsedParam[]
}

export type ParsedUniversalRouterCall = {
  readonly commands: readonly ParsedUniversalRouterCommand[]
}

const SWAP_COMMANDS = new Set<CommandType>([
  CommandType.V2_SWAP_EXACT_IN,
  CommandType.V2_SWAP_EXACT_OUT,
  CommandType.V3_SWAP_EXACT_IN,
  CommandType.V3_SWAP_EXACT_OUT,
])

const LEGACY_SWAP_ABI: Record<number, string[]> = {
  [CommandType.V3_SWAP_EXACT_IN]: ['address', 'uint256', 'uint256', 'bytes', 'bool'],
  [CommandType.V3_SWAP_EXACT_OUT]: ['address', 'uint256', 'uint256', 'bytes', 'bool'],
  [CommandType.V2_SWAP_EXACT_IN]: ['address', 'uint256', 'uint256', 'address[]', 'bool'],
  [CommandType.V2_SWAP_EXACT_OUT]: ['address', 'uint256', 'uint256', 'address[]', 'bool'],
}

const PARAM_NAMES: Partial<Record<CommandType, string[]>> = {
  [CommandType.V3_SWAP_EXACT_IN]: ['recipient', 'amountIn', 'amountOutMin', 'path', 'payerIsUser', 'minHopPriceX36'],
  [CommandType.V3_SWAP_EXACT_OUT]: ['recipient', 'amountOut', 'amountInMax', 'path', 'payerIsUser', 'minHopPriceX36'],
  [CommandType.V2_SWAP_EXACT_IN]: ['recipient', 'amountIn', 'amountOutMin', 'path', 'payerIsUser', 'minHopPriceX36'],
  [CommandType.V2_SWAP_EXACT_OUT]: ['recipient', 'amountOut', 'amountInMax', 'path', 'payerIsUser', 'minHopPriceX36'],
  [CommandType.WRAP_ETH]: ['recipient', 'amount'],
  [CommandType.UNWRAP_WETH]: ['recipient', 'amountMin'],
  [CommandType.UNWRAP_WETH_EXACT]: ['recipient', 'amount'],
  [CommandType.SWEEP]: ['token', 'recipient', 'amountMin'],
  [CommandType.TRANSFER]: ['token', 'recipient', 'value'],
  [CommandType.PAY_PORTION]: ['token', 'recipient', 'bips'],
  [CommandType.PAY_PORTION_FULL_PRECISION]: ['token', 'recipient', 'bips'],
  [CommandType.BALANCE_CHECK_ERC20]: ['owner', 'token', 'minBalance'],
  // Single tuple decode matches `abi.decode(input, (AcrossV4DepositV3Params))`
  [CommandType.ACROSS_V4_DEPOSIT_V3]: ['params'],
}

const EXECUTE_ABI = [
  'function execute(bytes commands, bytes[] inputs, uint256 deadline)',
  'function execute(bytes commands, bytes[] inputs)',
]

/** Parse-only interface (supports legacy 2-arg execute); production encode uses contractEncoding. */
const ROUTER_INTERFACE = new Interface(EXECUTE_ABI)

function parseCommandsHex(commands: string): CommandType[] {
  const hex = commands.startsWith('0x') ? commands.slice(2) : commands
  const types: CommandType[] = []
  for (let i = 0; i < hex.length; i += 2) {
    types.push(parseInt(hex.slice(i, i + 2), 16) as CommandType)
  }
  return types
}

function decodeV3Path(path: string, exactOut: boolean): unknown[] {
  const stripped = path.startsWith('0x') ? path.slice(2) : path
  const items: { tokenIn: string; tokenOut: string; fee: number }[] = []
  if (exactOut) {
    let tokenIn = `0x${stripped.slice(stripped.length - 40)}`
    let loc = stripped.length - 86
    while (loc >= 0) {
      const chunk = stripped.slice(loc, loc + 46)
      const tokenOut = `0x${chunk.slice(0, 40)}`
      const fee = parseInt(chunk.slice(40, 46), 16)
      items.push({ tokenIn, tokenOut, fee })
      tokenIn = tokenOut
      loc -= 46
    }
    return items
  }
  let tokenIn = `0x${stripped.slice(0, 40)}`
  let loc = 40
  while (loc < stripped.length) {
    const chunk = stripped.slice(loc, loc + 46)
    const fee = parseInt(chunk.slice(0, 6), 16)
    const tokenOut = `0x${chunk.slice(6, 46)}`
    items.push({ tokenIn, tokenOut, fee })
    tokenIn = tokenOut
    loc += 46
  }
  return items
}

function decodeWithTypes(types: string[], input: string): unknown[] {
  return defaultAbiCoder.decode(types, input) as unknown[]
}

function decodeCommand(type: CommandType, input: string, preferLegacy: boolean): ParsedUniversalRouterCommand {
  const commandName = CommandType[type] ?? `UNKNOWN_0x${type.toString(16)}`

  if (
    type === CommandType.V3_POSITION_MANAGER_CALL ||
    type === CommandType.V3_POSITION_MANAGER_PERMIT ||
    type === CommandType.V4_POSITION_MANAGER_CALL
  ) {
    return { commandName, commandType: type, params: [{ name: 'command', value: input }] }
  }

  if (type === CommandType.V4_SWAP) {
    return { commandName, commandType: type, params: [{ name: 'actions', value: input }] }
  }

  const modernTypes = ABI_DEFINITION[type]
  if (!modernTypes) {
    return { commandName, commandType: type, params: [{ name: 'raw', value: input }] }
  }

  let decoded: unknown[]
  const legacyTypes = LEGACY_SWAP_ABI[type]
  const tryLegacyFirst = preferLegacy && SWAP_COMMANDS.has(type) && legacyTypes !== undefined
  if (tryLegacyFirst) {
    try {
      decoded = decodeWithTypes(legacyTypes, input)
    } catch {
      decoded = decodeWithTypes(modernTypes, input)
    }
  } else {
    try {
      decoded = decodeWithTypes(modernTypes, input)
    } catch {
      if (SWAP_COMMANDS.has(type) && legacyTypes !== undefined) {
        decoded = decodeWithTypes(legacyTypes, input)
      } else {
        throw new Error(`Failed to decode command ${commandName}`)
      }
    }
  }

  const names = PARAM_NAMES[type] ?? modernTypes.map((t: string, i: number) => `arg${i}_${t}`)
  const params = decoded.map((value, i) => {
    const name = names[i] ?? `arg${i}`
    if (name === 'path' && typeof value === 'string') {
      const exactOut = type === CommandType.V3_SWAP_EXACT_OUT
      return { name, value: decodeV3Path(value, exactOut) }
    }
    return { name, value }
  })

  return { commandName, commandType: type, params }
}

export function parseUniversalRouterCalldata(
  calldata: string,
  options?: { universalRouterVersion?: UniversalRouterVersion }
): ParsedUniversalRouterCall | null {
  try {
    const tx = ROUTER_INTERFACE.parseTransaction({ data: calldata })
    if (!tx) {
      return null
    }
    const commands = tx.args[0] as string
    const inputs = tx.args[1] as string[]
    const preferLegacy = !swapUsesMinHopPriceX36(options?.universalRouterVersion ?? '2.0')
    const commandTypes = parseCommandsHex(commands)
    return {
      commands: commandTypes.map((commandType, i) => decodeCommand(commandType, inputs[i] ?? '0x', preferLegacy)),
    }
  } catch {
    return null
  }
}

/** Strip command revert flag (0x80) before mapping to SDK enum bytes. */
function baseCommandByte(type: CommandType): number {
  return type & ~ALLOW_REVERT_FLAG
}

/**
 * Map local planner command bytes to @uniswap/universal-router-sdk CommandType.
 * UNWRAP_WETH_EXACT (0x0f) is on UR Commands.sol / local planner but not yet in the SDK enum.
 */
export function toSdkCommandType(type: CommandType): SdkCommandType {
  const base = baseCommandByte(type)
  if (base === CommandType.UNWRAP_WETH_EXACT) {
    return SdkCommandType.UNWRAP_WETH
  }
  if (!isSdkCommandType(base)) {
    throw new Error(`Unsupported Universal Router command byte 0x${base.toString(16)}`)
  }
  return base
}

function sdkCommandName(commandType: SdkCommandType, fallback: string): string {
  const name = SdkCommandType[commandType]
  return typeof name === 'string' ? name : fallback
}

export function toUniversalRouterSdkCommand(cmd: ParsedUniversalRouterCommand): SdkUniversalRouterCommand {
  const commandType = toSdkCommandType(cmd.commandType)
  return {
    commandName: sdkCommandName(commandType, cmd.commandName),
    commandType,
    params: cmd.params.map(
      (p): SdkParam => ({
        name: p.name,
        value: p.value,
      })
    ),
  }
}

/** Shape consumed by extension / SDK CommandParser (same as UniversalRouterCall). */
export function toUniversalRouterSdkCall(parsed: ParsedUniversalRouterCall): SdkUniversalRouterCall {
  return {
    commands: parsed.commands.map(toUniversalRouterSdkCommand),
  }
}
