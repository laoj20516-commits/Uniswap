import type { Hash, Address } from 'viem';
import { fetchWithApiKey } from './getApiKey';

export interface SubmitPermit2Body {
  signature: Hash;
  nonce:     bigint;
  token:     Address;
  chainId:   number;
}

export async function submitPermit2(
  body: SubmitPermit2Body & { from: string },
  csrfToken: string,
) {
  // 按后端要求组装参数
  const payload = {
    signature: body.signature,
    permitData: {
      token: body.token,
      nonce: body.nonce,
    },
    from: body.from,
    chainId: body.chainId,
  };

  // 使用fetchWithApiKey保证x-api-key
  const res = await fetchWithApiKey('/api/permit2/submit', {
    method: 'POST',
    headers: {
      'Content-Type' : 'application/json',
      'X-CSRF-Token' : csrfToken,
    },
    body: JSON.stringify(payload, (key, value) => typeof value === 'bigint' ? value.toString() : value),
  });

  if (!res.ok) {
    let errDetail = '';
    try { errDetail = await res.text(); } catch {}
    throw new Error(`Submit permit2 failed: ${res.status} ${errDetail}`);
  }
  return res.json(); // { txHash, status, … }
}
