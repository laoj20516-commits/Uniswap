import { Hash, verifyTypedData } from 'viem'
import { domain, PERMIT2_PERMIT_SINGLE_TYPES, type Permit2PermitSingleMessage } from './permit712.js'

export async function isValidPermit2Signature(
  chainId: number,
  message: Permit2PermitSingleMessage,
  signature: Hash,
  expected: `0x${string}`,
): Promise<boolean> {
  return verifyTypedData({
    address: expected,
    domain: domain(chainId),
    types: PERMIT2_PERMIT_SINGLE_TYPES,
    primaryType: 'PermitSingle',
    message,
    signature,
  })
}
