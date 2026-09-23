import { getLogger } from 'utilities/src/logger/logger'
import api from 'utils/api'
import type { SerializablePermitSingle } from 'types/permit2'
import { toPermit2SubmitWirePayload } from 'utils/permit2'
import { getAddress, type Address, type Hash } from 'viem'

export interface SubmitPermit2Body {
  signature: Hash
  nonce: bigint
  token: Address
  chainId: number
  csrfToken?: string
  /** 与 EIP-712 签名一致的完整 PermitSingle，供后端验签 */
  serializedPermit: SerializablePermitSingle
}

/**
 * 提交 Permit2 签名到后端。
 * Wire body matches {@link toPermit2SubmitWirePayload}; optional `csrfToken` is appended
 * on the same JSON payload (axios also sends CSRF via header separately).
 */
export async function submitPermit2(body: SubmitPermit2Body & { from: Address | string }) {
  const from = getAddress(body.from)
  const wire = toPermit2SubmitWirePayload({
    signature: body.signature,
    serializedPermit: body.serializedPermit,
    from,
    chainId: body.chainId,
  })

  // Same POST JSON as wire, plus optional csrfToken field when provided by the flow.
  const payload: Record<string, unknown> = body.csrfToken
    ? { ...wire, csrfToken: body.csrfToken }
    : { ...wire }

  try {
    const res = await api.post('/permit2/submit', payload, {
      transformRequest: [
        (data) =>
          JSON.stringify(data, (_key, value) =>
            typeof value === 'bigint' ? value.toString() : value,
          ),
      ],
    })

    return res.data
  } catch (err: unknown) {
    // 生产标准：详细日志
    getLogger().debug(
      'permit2Service',
      'submitPermit2',
      'error:',
      err instanceof Error ? err.message : 'Unknown error',
    )

    // 检查是否返回 HTML（路由未命中）
    const errorResponse = err as { response?: { data?: unknown; status?: number } }
    if (
      errorResponse.response?.data &&
      typeof errorResponse.response.data === 'string' &&
      (errorResponse.response.data.includes('<!doctype') ||
        errorResponse.response.data.includes('<html'))
    ) {
      throw new Error('API 返回 HTML，请检查后端服务是否正常运行')
    }

    // 抛出标准错误
    throw new Error(
      `Submit permit2 failed: ${errorResponse.response?.status || 'Network error'} - ${
        (errorResponse.response?.data as { message?: string })?.message ||
        (err instanceof Error ? err.message : 'Unknown error')
      }`,
    )
  }
}
