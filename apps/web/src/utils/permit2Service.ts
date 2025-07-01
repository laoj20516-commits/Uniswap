import type { Hash, Address } from 'viem';
import api from './api';

export interface SubmitPermit2Body {
  signature: Hash;
  nonce:     bigint;
  token:     Address;
  chainId:   number;
  csrfToken?: string;
}

/**
 * 提交 Permit2 签名到后端
 * @param body Permit2 提交参数
 * @returns Promise<{ txHash: string, status: string, ... }> 提交结果
 */
export async function submitPermit2(
  body: SubmitPermit2Body & { from: string }
) {
  // 按后端要求组装参数
  const payload: any = {
    signature: body.signature,
    permitData: {
      token: body.token,
      nonce: body.nonce,
    },
    from: body.from,
    chainId: body.chainId,
  };
  if (body.csrfToken) {
    payload.csrfToken = body.csrfToken;
  }

  try {
    const res = await api.post('/permit2/submit', payload, {
      transformRequest: [(data) => JSON.stringify(data, (key, value) => 
        typeof value === 'bigint' ? value.toString() : value
      )],
    });
    
    return res.data;
  } catch (err: any) {
    // 生产标准：详细日志
    console.error('[submitPermit2] error:', err.message, err.response?.data);
    
    // 检查是否返回 HTML（路由未命中）
    if (err.response?.data && typeof err.response.data === 'string' && 
        (err.response.data.includes('<!doctype') || err.response.data.includes('<html'))) {
      throw new Error('API 返回 HTML，请检查后端服务是否正常运行');
    }
    
    // 抛出标准错误
    throw new Error(`Submit permit2 failed: ${err.response?.status || 'Network error'} - ${err.response?.data?.message || err.message}`);
  }
}
