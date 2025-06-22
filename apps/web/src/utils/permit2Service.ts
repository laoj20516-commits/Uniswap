import type { Hash, Address } from 'viem';
import { fetchWithApiKey } from './getApiKey';

export interface SubmitPermit2Body {
  signature: Hash;
  nonce:     bigint;
  token:     Address;
  chainId:   number;
  csrfToken?: string;
}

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

  // 使用fetchWithApiKey保证x-api-key和CSRF token自动注入
  const res = await fetchWithApiKey('/api/permit2/submit', {
    method: 'POST',
    body: JSON.stringify(payload, (key, value) => typeof value === 'bigint' ? value.toString() : value),
  });

  if (!res.ok) {
    let errDetail = '';
    let rawText = '';
    try { rawText = await res.text(); errDetail = rawText; } catch {}
    // 检查是否返回 HTML
    if (rawText.trim().startsWith('<')) {
      // eslint-disable-next-line no-console
      console.error('[permit2Service] API 返回 HTML，可能路由未命中或后端未启动:', rawText.slice(0, 200));
      throw new Error('API 返回 HTML，可能路由未命中或后端未启动');
    }
    throw new Error(`Submit permit2 failed: ${res.status} ${errDetail}`);
  }
  return res.json(); // { txHash, status, … }
}
