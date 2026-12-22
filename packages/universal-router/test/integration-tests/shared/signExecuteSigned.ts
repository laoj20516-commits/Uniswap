import { BigNumberish, BytesLike, Signer, Wallet } from 'ethers'
import { ethers } from 'hardhat'
export const EXECUTE_SIGNED_TYPES = {
  ExecuteSigned: [
    { name: 'commands', type: 'bytes' },
    { name: 'inputs', type: 'bytes[]' },
    { name: 'intent', type: 'bytes32' },
    { name: 'data', type: 'bytes32' },
    { name: 'sender', type: 'address' },
    { name: 'nonce', type: 'bytes32' },
    { name: 'deadline', type: 'uint256' },
  ],
}

export type ExecuteSignedSignParams = {
  commands: BytesLike
  inputs: BytesLike[]
  intent: BytesLike
  data: BytesLike
  verifySender: boolean
  nonce: BytesLike
  deadline: BigNumberish
}

/** bytes32 nonce sentinel: skip on-chain nonce tracking (matches `bytes32(type(uint256).max)`). */
export const OPTIONAL_NONCE_BYTES32 = '0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff'

/** EIP-712 signature for `UniversalRouter.executeSigned` (domain version `2`). */
export async function signExecuteSigned(
  signer: Signer,
  routerAddress: string,
  params: ExecuteSignedSignParams,
  /** When `verifySender` is true, must match `msg.sender` of the `executeSigned` tx (often not the signing key). */
  txSender?: string
): Promise<string> {
  const wallet = signer as Wallet
  if (typeof wallet._signTypedData !== 'function') {
    throw new Error('signExecuteSigned requires a Wallet or SignerWithAddress with EIP-712 support')
  }
  const provider = wallet.provider
  if (!provider) {
    throw new Error('signExecuteSigned requires a signer with a provider')
  }
  const network = await provider.getNetwork()
  const sender = params.verifySender ? txSender ?? (await wallet.getAddress()) : ethers.constants.AddressZero
  const domain = {
    name: 'UniversalRouter',
    version: '2',
    chainId: network.chainId,
    verifyingContract: routerAddress,
  }
  const value = {
    commands: params.commands,
    inputs: params.inputs,
    intent: params.intent,
    data: params.data,
    sender,
    nonce: params.nonce,
    deadline: params.deadline,
  }
  return wallet._signTypedData(domain, EXECUTE_SIGNED_TYPES, value)
}
