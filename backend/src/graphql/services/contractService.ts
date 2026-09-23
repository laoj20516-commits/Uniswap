/**
 * Contract Service (IContract)
 *
 * 与 schema 中 IContract 接口对齐：type Token implements IContract、type NftContract implements IContract。
 * 提供统一的 chain 校验、id 生成、contract 形状规范化，供 Token / NftContract 等实现类共用。
 *
 * 约定：
 * - chain 校验与 chainId 转换统一走 chainService（本服务仅做 IContract 语义封装）。
 * - id 格式与缓存键一致：Token 为 "CHAIN:ADDRESS"（空 address 时第三段为空）；NftContract 可为 "CHAIN_ADDRESS" 或 "CHAIN:ADDRESS"。
 */

import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type { ContractInput } from '../../types/graphql.inputs.js'
import {
  getChainFromChainId,
  normalizeChain,
  validateChain,
  validateChainWithWarning,
} from './chainService.js'

/**
 * SDK / local-data chain labels that are not GraphQL Chain enum members.
 * Until schema adds these chains, map to UNKNOWN_CHAIN for IContract.chain resolution.
 */
const SDK_CHAIN_ALIASES: Readonly<Record<string, Chain>> = {
  MONAD: ChainEnum.Monad,
  LINEA: ChainEnum.UnknownChain,
  MEGAETH: ChainEnum.UnknownChain,
  TEMPO: ChainEnum.UnknownChain,
}

/** Normalize chain inputs from local token data (numeric chainId, numeric strings, SDK-only names). */
function coerceContractChainInput(chain: Chain | string | number): Chain | string {
  if (typeof chain === 'number') {
    if (!Number.isFinite(chain)) {
      return String(chain)
    }
    const fromId = getChainFromChainId(Math.trunc(chain))
    return fromId ?? String(chain)
  }
  if (typeof chain !== 'string') {
    return chain
  }
  const trimmed = chain.trim()
  if (/^\d+$/.test(trimmed)) {
    const fromId = getChainFromChainId(parseInt(trimmed, 10))
    if (fromId) {
      return fromId
    }
  }
  const alias = SDK_CHAIN_ALIASES[trimmed.toUpperCase()]
  if (alias) {
    return alias
  }
  return chain
}

/** IContract 形状：schema interface IContract { chain: Chain!, address: String } */
export interface IContractShape {
  chain: Chain
  address?: string | null
}

/**
 * 校验并返回可用于 IContract.chain 的 Chain。
 * 查询入口（如 token、nftAssets）建议用 resolveContractChainWithWarning，测试网会打 warning。
 * Local/JSON may store chainId in `chain` (1 / "1"); coerce to GraphQL Chain enum at this boundary only.
 * Do not pass raw chainId into getChainId — getChainId accepts GraphQL Chain enum only.
 */
export function resolveContractChain(
  chain: Chain | string | number | null | undefined,
  operation = 'contract',
): Chain {
  if (chain == null || (typeof chain === 'string' && chain.trim() === '')) {
    return normalizeChain(undefined) as Chain
  }
  return validateChain(coerceContractChainInput(chain), operation)
}

/**
 * 同 resolveContractChain，但使用 validateChainWithWarning（测试网会打 warning）。
 */
export function resolveContractChainWithWarning(
  chain: Chain | string | number | null | undefined,
  operation: string,
): Chain {
  if (chain == null || (typeof chain === 'string' && chain.trim() === '')) {
    return normalizeChain(undefined) as Chain
  }
  return validateChainWithWarning(coerceContractChainInput(chain) as Chain, operation)
}

/**
 * 生成 IContract 的 id 字段。
 * Token：与缓存键一致，格式 "CHAIN:ADDRESS"（address 为空时 "CHAIN:"）。
 * NftContract：格式 "CHAIN:ADDRESS" 或 "CHAIN_ADDRESS"（与现有 NftContractResolver 兼容）。
 */
export function resolveContractId(
  chain: Chain,
  address: string | null | undefined,
  options?: { separator?: ':' | '_' },
): string {
  const sep = options?.separator ?? ':'
  const a = address == null || address === '' ? '' : String(address).trim()
  return `${chain}${sep}${a}`
}

/**
 * 规范化 IContract 的 chain + address，返回可用于 resolver 的 { chain, address }。
 * chain 会校验并转为大写 Chain；address 仅做 trim，不在此处做 DEFAULT_NATIVE_ADDRESS / NATIVE 解析（由 AddressValidator.resolveGraphQLTokenAddress 等负责）。
 */
export function normalizeContractForIContract(
  chain: Chain | string | null | undefined,
  address: string | null | undefined,
): IContractShape {
  const resolvedChain = resolveContractChain(chain)
  const resolvedAddress =
    address == null || (typeof address === 'string' && address.trim() === '')
      ? undefined
      : String(address).trim()
  return { chain: resolvedChain, address: resolvedAddress ?? undefined }
}

/**
 * 从 GraphQL ContractInput 规范化得到 IContractShape。
 * 用于 portfolios(lookupTokens)、token 等接收 ContractInput 的查询参数统一处理。
 */
export function normalizeFromContractInput(
  input: ContractInput | null | undefined,
): IContractShape {
  if (input == null || typeof input !== 'object') {
    return normalizeContractForIContract(undefined, undefined)
  }
  return normalizeContractForIContract(input.chain, input.address)
}
