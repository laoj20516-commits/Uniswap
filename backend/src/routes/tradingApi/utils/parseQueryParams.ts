/**
 * Trading API query parameter parsing helpers.
 * 统一解析 GET 请求的 query 参数（如 chainId），减少路由层重复校验逻辑。
 */

import { AddressValidator } from '../../../graphql/utils/validation.js'
import type { Chain } from '../../../types/chain.js'

export interface ParseChainIdResult {
  backendChainId: number
  chain: Chain
}

/**
 * 解析并校验「链 ID」查询参数（数字字符串）。
 * 用于 GET /v1/swaps（chainId）、GET /v1/swappable_tokens（tokenInChainId）等。
 * 与前端一致：swappable_tokens 不传默认值，缺参即 400；其他需要默认时可传 defaultValue。
 *
 * @param paramValue - 原始 query 值（如 req.query.chainId）
 * @param paramName - 参数名，用于错误信息（如 'chainId' | 'tokenInChainId'）
 * @param defaultValue - 可选：当 paramValue 为空时使用的默认值（swappable_tokens 不传，表示必填）
 * @returns { backendChainId, chain }
 * @throws AddressValidator.ValidationError 当格式无效或链不支持时
 */
export function parseAndValidateChainId(
  paramValue: string | undefined,
  paramName: string,
  defaultValue?: string
): ParseChainIdResult {
  const raw = paramValue != null ? String(paramValue).trim() : ''
  const value = raw || (defaultValue ?? '').trim()
  if (value === '') {
    throw new AddressValidator.ValidationError(
      paramName,
      paramValue ?? value,
      paramName === 'chainId' ? 'chainId is required' : `${paramName} is required`
    )
  }
  const parsed = parseInt(value, 10)
  if (Number.isNaN(parsed)) {
    throw new AddressValidator.ValidationError(
      paramName,
      paramValue ?? value,
      `Invalid ${paramName} format: ${paramValue}. Expected a number.`
    )
  }
  const chain = AddressValidator.validateChainFromChainId(parsed, paramName)
  return { backendChainId: parsed, chain }
}
