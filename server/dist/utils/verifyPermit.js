import { verifyTypedData } from 'viem';
import { domain, types } from './permit712.js';
export async function isValidPermit2Signature(chainId, message, signature, expected) {
    return verifyTypedData({
        address: expected,
        domain: domain(chainId),
        types,
        primaryType: 'PermitSingle',
        message: message, // 断言 any，兼容 viem 类型
        signature,
    });
}
//# sourceMappingURL=verifyPermit.js.map