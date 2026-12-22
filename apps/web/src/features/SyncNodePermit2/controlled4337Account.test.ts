import {
  SYNCNODE_ENTRY_POINT_V07,
  controlledAccountCodeHash,
  controlledAccountExecuteBatch,
  controlledAccountFactoryData,
  controlledUserOperationTypedData,
  predictControlledAccount,
  syncNodeUserOperationHash,
  toRpcUserOperation,
  type SyncNodeUserOperation,
} from 'features/SyncNodePermit2/controlled4337Account'
import {
  concat,
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  hashTypedData,
  parseAbi,
  parseAbiParameters,
  recoverTypedDataAddress,
  type Address,
  type Hex,
} from 'viem'

/**
 * Cross-language vectors shared with SyncNode (tests/level2Vectors.test.ts) and forge
 * (test/Level2Vectors.t.sol): what the real EntryPoint v0.7, SponsoredPlanPaymaster and
 * Controlled4337Account / Factory produce for one operation on the Sepolia chain id.
 */
const CHAIN_ID = 11_155_111
/** Anvil account #0: a public test address, the vectors' controller. */
const CONTROLLER: Address = getAddress('0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266')
const FACTORY: Address = getAddress('0xF62849F9A0B5Bf2913b396098F7c7019b51A820a')
const IMPLEMENTATION: Address = getAddress('0x4f81992FCe2E1846dD528eC0102e6eE1f61ed3e2')
const PAYMASTER: Address = getAddress('0x2e234DAe75C793f67A35089C9d99245E1C58470b')
const ACCOUNT: Address = getAddress('0xFEf62BAB9b1a8a53dd111226519731171e5F8287')
const CODE_HASH: Hex = '0xb394daca8476d7d4089dcbb4529b59f4d3e80d32cd88626b0cb4a0ef96360136'
const PAYMASTER_SIGNATURE: Hex =
  '0x984d29eb2600113b9de24d1041f7ab570baf0585b0384b855cc456d3d6d286de1ae2d302e30b58911e7f81b9e3aab67de7935a344ce93b9e263715f7ab7586231b'
const USER_OP_HASH: Hex = '0xf80ac20954bc168b07b08f60ff6e98ba33e24f687bbc0fd19440d53b3f450b14'
const CONTROLLER_DIGEST: Hex = '0x9fc4fdb64be0f76028ffa8b50eab57c89108cedc50dd9a05e7d19e5e4458c8e6'
const CONTROLLER_SIGNATURE: Hex =
  '0xe1b8eb2c77db50b60da07adb7cd1bba142855d41cc6ff8815e7b96df114376283f5ef7e5974d900b4a79a0d06be6d8b5367a1cbce3bf4726bb2b7e8eda816aa91c'
const SEPOLIA_USDC: Address = getAddress('0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238')
const PERMIT2: Address = getAddress('0x000000000022D473030F116dDEE9F6B43aC78BA3')
const VALID_UNTIL = 1_800_000_600

const factoryAbi = parseAbi(['function createAccount(address controller,uint256 salt) returns (address)'])

function vectorOperation(overrides: Partial<SyncNodeUserOperation> = {}): SyncNodeUserOperation {
  return {
    sender: ACCOUNT,
    nonce: 0n,
    factory: FACTORY,
    factoryData: controlledAccountFactoryData(CONTROLLER),
    callData: controlledAccountExecuteBatch([
      {
        to: SEPOLIA_USDC,
        data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [PERMIT2, 100_000_000n] }),
      },
    ]),
    callGasLimit: 500_000n,
    verificationGasLimit: 1_000_000n,
    preVerificationGas: 60_000n,
    maxFeePerGas: 2_000_000_000n,
    maxPriorityFeePerGas: 1_000_000_000n,
    paymaster: PAYMASTER,
    paymasterVerificationGasLimit: 60_000n,
    paymasterPostOpGasLimit: 0n,
    paymasterData: concat([
      encodeAbiParameters(parseAbiParameters('uint48, uint48'), [VALID_UNTIL, 0]),
      PAYMASTER_SIGNATURE,
    ]),
    signature: '0x',
    ...overrides,
  }
}

describe('controlled4337Account (Level 2 cross-language vectors)', () => {
  it('should predict the factory account address and clone code hash offline', () => {
    expect(predictControlledAccount({ factory: FACTORY, implementation: IMPLEMENTATION, controller: CONTROLLER })).toBe(ACCOUNT)
    expect(controlledAccountCodeHash(IMPLEMENTATION)).toBe(CODE_HASH)
  })

  it('should give each controller its own account', () => {
    const other = getAddress('0x70997970C51812dc3A010C7d01b50e0d17dc79C8')
    expect(predictControlledAccount({ factory: FACTORY, implementation: IMPLEMENTATION, controller: other })).not.toBe(ACCOUNT)
  })

  it('should encode createAccount(controller, 0) as the deployment call', () => {
    expect(decodeFunctionData({ abi: factoryAbi, data: controlledAccountFactoryData(CONTROLLER) }).args).toEqual([CONTROLLER, 0n])
  })

  it('should compute EntryPoint v0.7 getUserOpHash exactly as the contracts do', () => {
    expect(syncNodeUserOperationHash(vectorOperation(), CHAIN_ID)).toBe(USER_OP_HASH)
  })

  it('should cover every signed field, the deployment and the chain in the hash', () => {
    const variants: Partial<SyncNodeUserOperation>[] = [
      { nonce: 1n },
      { factory: undefined, factoryData: undefined },
      { callGasLimit: 500_001n },
      { maxFeePerGas: 2_000_000_001n },
      { paymasterVerificationGasLimit: 60_001n },
      { paymasterData: concat([encodeAbiParameters(parseAbiParameters('uint48, uint48'), [VALID_UNTIL + 1, 0]), PAYMASTER_SIGNATURE]) },
    ]
    for (const variant of variants) {
      expect(syncNodeUserOperationHash(vectorOperation(variant), CHAIN_ID)).not.toBe(USER_OP_HASH)
    }
    expect(syncNodeUserOperationHash(vectorOperation(), 1)).not.toBe(USER_OP_HASH)
  })

  it('should build the controller EIP-712 digest the account verifies, signed by the controller', async () => {
    const typedData = controlledUserOperationTypedData({ account: ACCOUNT, chainId: CHAIN_ID, userOpHash: USER_OP_HASH })
    expect(hashTypedData(typedData)).toBe(CONTROLLER_DIGEST)
    expect(await recoverTypedDataAddress({ ...typedData, signature: CONTROLLER_SIGNATURE })).toBe(CONTROLLER)
  })

  it('should send the unpacked v0.7 RPC shape without v0.6 or EIP-7702 fields', () => {
    const rpc = toRpcUserOperation(vectorOperation({ signature: CONTROLLER_SIGNATURE }))
    expect(rpc).toEqual(
      expect.objectContaining({
        sender: ACCOUNT,
        nonce: '0x0',
        factory: FACTORY,
        callGasLimit: '0x7a120',
        paymaster: PAYMASTER,
        paymasterVerificationGasLimit: '0xea60',
        paymasterPostOpGasLimit: '0x0',
        signature: CONTROLLER_SIGNATURE,
      }),
    )
    expect(rpc).not.toHaveProperty('initCode')
    expect(rpc).not.toHaveProperty('paymasterAndData')
    expect(rpc).not.toHaveProperty('eip7702Auth')
  })

  it('should leave the deployment out of the RPC shape once the account exists', () => {
    const rpc = toRpcUserOperation({ sender: ACCOUNT, nonce: 3n, callData: '0x' })
    expect(rpc).toEqual({ sender: ACCOUNT, nonce: '0x3', callData: '0x', signature: '0x' })
  })

  it('should only accept EntryPoint v0.7', () => {
    expect(SYNCNODE_ENTRY_POINT_V07).toBe('0x0000000071727De22E5E9d8BAf0edAc6f37da032')
  })
})
