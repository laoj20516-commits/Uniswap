import { Hash, verifyTypedData } from 'viem';
import { domain, types, buildMessage } from './permit712.js';

export async function isValidPermit2Signature(
  chainId : number,
  message : ReturnType<typeof buildMessage>,
  signature: Hash,
  expected : `0x${string}`,
): Promise<boolean> {
  return verifyTypedData({
    address: expected,
    domain : domain(chainId),
    types,
    primaryType: 'PermitSingle',
    message: message as any, // 断言 any，兼容 viem 类型
    signature,
  });
}
