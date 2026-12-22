import {
  concat,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  getContractAddress,
  keccak256,
  pad,
  parseAbi,
  parseAbiParameters,
  toHex,
  type Address,
  type Hex,
} from 'viem'

/** The only EntryPoint Level 2 accounts accept (v0.7). */
export const SYNCNODE_ENTRY_POINT_V07: Address = getAddress('0x0000000071727De22E5E9d8BAf0edAc6f37da032')

/** Level 2 issues one account per controller: `createAccount(controller, 0)`. */
const ACCOUNT_SALT = 0n

const controlled4337AccountAbi = parseAbi([
  'function executeBatch((address target,uint256 value,bytes data)[] calls)',
  'function emergencyExit(address[] tokens,address[] spenders)',
])

const controlled4337FactoryAbi = parseAbi(['function createAccount(address controller,uint256 salt) returns (address)'])

export const entryPointGetNonceAbi = parseAbi(['function getNonce(address sender,uint192 key) view returns (uint256)'])

/** EIP-1167 minimal proxy around `implementation` (OpenZeppelin v5 `Clones`). */
function cloneRuntimeCode(implementation: Address): Hex {
  return concat(['0x363d3d373d3d3d363d73', getAddress(implementation), '0x5af43d82803e903d91602b57fd5bf3'])
}

/** keccak256 of the runtime code of every account in the generation of `implementation`. */
export function controlledAccountCodeHash(implementation: Address): Hex {
  return keccak256(cloneRuntimeCode(implementation))
}

/** `Controlled4337AccountFactory.getAddress(controller, 0)`, computed offline. */
export function predictControlledAccount(input: { factory: Address; implementation: Address; controller: Address }): Address {
  return getContractAddress({
    opcode: 'CREATE2',
    from: getAddress(input.factory),
    salt: keccak256(encodeAbiParameters(parseAbiParameters('address, uint256'), [getAddress(input.controller), ACCOUNT_SALT])),
    bytecode: concat(['0x3d602d80600a3d3981f3', cloneRuntimeCode(input.implementation)]),
  })
}

/** `factoryData` deploying the controller's account. */
export function controlledAccountFactoryData(controller: Address): Hex {
  return encodeFunctionData({
    abi: controlled4337FactoryAbi,
    functionName: 'createAccount',
    args: [getAddress(controller), ACCOUNT_SALT],
  })
}

/**
 * `emergencyExit([token], [spender])`, sent by the controller itself (it pays the gas): Permit2
 * lockdown for the spender, `approve(Permit2, 0)`, and the account's token balance back to the controller.
 */
export function controlledAccountEmergencyExit(input: { token: Address; spender: Address }): Hex {
  return encodeFunctionData({
    abi: controlled4337AccountAbi,
    functionName: 'emergencyExit',
    args: [[getAddress(input.token)], [getAddress(input.spender)]],
  })
}

export function controlledAccountExecuteBatch(calls: readonly { to: Address; data: Hex }[]): Hex {
  return encodeFunctionData({
    abi: controlled4337AccountAbi,
    functionName: 'executeBatch',
    args: [calls.map((call) => ({ target: call.to, value: 0n, data: call.data }))],
  })
}

/**
 * What the controller signs (`eth_signTypedData_v4`): `ControlledUserOperation(bytes32 userOpHash)`
 * in the account's own domain, so a signature only ever validates for one account on one chain.
 */
export function controlledUserOperationTypedData(input: { account: Address; chainId: number; userOpHash: Hex }) {
  return {
    domain: {
      name: 'Controlled4337Account',
      version: '1',
      chainId: input.chainId,
      verifyingContract: getAddress(input.account),
    },
    types: { ControlledUserOperation: [{ name: 'userOpHash', type: 'bytes32' }] },
    primaryType: 'ControlledUserOperation',
    message: { userOpHash: input.userOpHash },
  } as const
}

/** An EntryPoint v0.7 UserOperation with every field the paymaster signs over. */
export type SyncNodeUserOperation = {
  sender: Address
  nonce: bigint
  /** Set while the account has no code: the operation deploys it first. */
  factory?: Address
  factoryData?: Hex
  callData: Hex
  callGasLimit: bigint
  verificationGasLimit: bigint
  preVerificationGas: bigint
  maxFeePerGas: bigint
  maxPriorityFeePerGas: bigint
  paymaster: Address
  paymasterVerificationGasLimit: bigint
  paymasterPostOpGasLimit: bigint
  paymasterData: Hex
  signature: Hex
}

function uint128Pair(high: bigint, low: bigint): Hex {
  return concat([pad(toHex(high), { size: 16 }), pad(toHex(low), { size: 16 })])
}

/** `EntryPoint.getUserOpHash` for v0.7: the hash the controller's EIP-712 signature covers. */
export function syncNodeUserOperationHash(op: SyncNodeUserOperation, chainId: number): Hex {
  const initCode = op.factory ? concat([op.factory, op.factoryData ?? '0x']) : '0x'
  const paymasterAndData = concat([
    op.paymaster,
    uint128Pair(op.paymasterVerificationGasLimit, op.paymasterPostOpGasLimit),
    op.paymasterData,
  ])
  const packed = keccak256(
    encodeAbiParameters(
      parseAbiParameters('address, uint256, bytes32, bytes32, bytes32, uint256, bytes32, bytes32'),
      [
        getAddress(op.sender),
        op.nonce,
        keccak256(initCode),
        keccak256(op.callData),
        uint128Pair(op.verificationGasLimit, op.callGasLimit),
        op.preVerificationGas,
        uint128Pair(op.maxPriorityFeePerGas, op.maxFeePerGas),
        keccak256(paymasterAndData),
      ],
    ),
  )
  return keccak256(
    encodeAbiParameters(parseAbiParameters('bytes32, address, uint256'), [packed, SYNCNODE_ENTRY_POINT_V07, BigInt(chainId)]),
  )
}

/** ERC-4337 JSON-RPC shape (unpacked v0.7, quantities as hex) for the paymaster gate and the bundler. */
export function toRpcUserOperation(op: Partial<SyncNodeUserOperation> & Pick<SyncNodeUserOperation, 'sender' | 'nonce' | 'callData'>) {
  const quantity = (value: bigint | undefined): Hex | undefined => (value === undefined ? undefined : toHex(value))
  const fields: Record<string, Hex | Address | undefined> = {
    sender: op.sender,
    nonce: toHex(op.nonce),
    factory: op.factory,
    factoryData: op.factory ? (op.factoryData ?? '0x') : undefined,
    callData: op.callData,
    callGasLimit: quantity(op.callGasLimit),
    verificationGasLimit: quantity(op.verificationGasLimit),
    preVerificationGas: quantity(op.preVerificationGas),
    maxFeePerGas: quantity(op.maxFeePerGas),
    maxPriorityFeePerGas: quantity(op.maxPriorityFeePerGas),
    paymaster: op.paymaster,
    paymasterVerificationGasLimit: quantity(op.paymasterVerificationGasLimit),
    paymasterPostOpGasLimit: quantity(op.paymasterPostOpGasLimit),
    paymasterData: op.paymasterData,
    signature: op.signature ?? '0x',
  }
  return Object.fromEntries(Object.entries(fields).filter((entry): entry is [string, Hex] => entry[1] !== undefined))
}
