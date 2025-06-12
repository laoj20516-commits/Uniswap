import { useCallback, useMemo } from 'react';
import { Address, getAddress, isAddress } from 'viem';
import { usePermit2Context } from './usePermit2Context';
import { EnhancedPermitSingle, PermitOptions } from '../types/permit2';
import { PERMIT2_TYPE, getPermit2Address } from '../constants/permit2';
import { validateUint48 } from '../utils/permit2';

/**
 * 时间常量（单位：秒）
 */
const TIME_CONSTANTS = {
  // 默认授权时长 - 7天
  DEFAULT_DEADLINE: 7 * 86400,

  // 最小授权时长 - 5分钟（安全下限）
  MIN_DEADLINE: 300,

  // 最大授权时长 - 30天（安全上限）
  MAX_DEADLINE: 30 * 86400,

  // 缓冲时间 - 30秒（为交易提交留出缓冲）
  BUFFER_TIME: 30
};

/**
 * EIP-712 域类型定义
 */
interface EIP712Domain {
  name: string;
  chainId: number;
  verifyingContract: Address;
}

/**
 * Permit2构建结果
 */
interface Permit2BuildResult {
  domain: EIP712Domain;
  types: typeof PERMIT2_TYPE;
  message: EnhancedPermitSingle;
}

/**
 * usePermit2Builder Hook
 * 用于构建符合 Permit2 协议的 EIP-712 签名数据
 */
export function usePermit2Builder() {
  const { chainId } = usePermit2Context();

  // 预计算常量值
  const constants = useMemo(() => ({
    permitName: 'Permit2',
    verifyingContract: chainId ? getPermit2Address(chainId) : null
  }), [chainId]);

  /**
   * 构建 Permit2 签名数据
   */
  return useCallback((
    params: {
      chainId: number;
      token: Address;
      spender: Address;
      amount: bigint;
      deadline?: bigint;
      nonce: bigint;
    }
  ): Permit2BuildResult => {
    console.log('[usePermit2Builder] Building permit data:', params);

    try {
      const { chainId, token, spender, amount, deadline, nonce } = params;

      // 验证参数
      if (!isAddress(token)) {
        throw new Error('INVALID_TOKEN_ADDRESS');
      }
      if (!isAddress(spender)) {
        throw new Error('INVALID_SPENDER_ADDRESS');
      }
      if (amount <= 0n) {
        throw new Error('INVALID_AMOUNT');
      }
      if (nonce < 0n) {
        throw new Error('INVALID_NONCE');
      }

      // 设置默认过期时间（24小时）
      const defaultDeadline = BigInt(Math.floor(Date.now() / 1000) + 86400);
      const finalDeadline = deadline ?? defaultDeadline;

      // 验证过期时间
      if (finalDeadline <= BigInt(Math.floor(Date.now() / 1000))) {
        throw new Error('INVALID_DEADLINE');
      }

      // 构建 permit 对象
      const permit = {
        details: {
          token: getAddress(token),
          amount,
          expiration: finalDeadline,
          nonce
        },
        spender: getAddress(spender),
        sigDeadline: finalDeadline,
        chainId
      };

      console.log('[usePermit2Builder] Built permit object:', permit);

      // 构建 EIP-712 域
      const domain = {
        name: 'Permit2',
        chainId,
        verifyingContract: getPermit2Address(chainId)
      };

      console.log('[usePermit2Builder] Built domain:', domain);

      return {
        domain,
        types: PERMIT2_TYPE,
        message: permit
      };
    } catch (err) {
      console.error('[usePermit2Builder] Error building permit data:', err);
      throw err;
    }
  }, []);
}
