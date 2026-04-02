/**
 * Test stub for getTokenProject (avoids compiling the real module which uses import.meta).
 */
import type { LocalTokenDataSource } from '../types/dataSource.types.js'
import type { SafetyLevel, Image } from '../types/graphql.js'

export interface TokenProject {
  id?: string
  name?: string | null
  description?: string | null
  homepageUrl?: string | null
  twitterName?: string | null
  logoUrl?: string | null
  logo: Image | null
  smallLogo?: Image | null
  isSpam: boolean
  spamCode?: number | null
  safetyLevel: SafetyLevel
  __typename?: string
}

const defaultProject: TokenProject = {
  logo: { url: '', id: '' } as Image,
  isSpam: false,
  safetyLevel: 'VERIFIED' as SafetyLevel,
}

export async function getLocalTokenFromService(
  _chainId: number,
  _tokenAddress?: string | null
): Promise<LocalTokenDataSource | null> {
  return null
}

export async function getTokenProject(
  _chainId: number,
  _address: string,
  _options?: { totalValueLockedUSD?: string; volumeUSD?: string }
): Promise<TokenProject> {
  return defaultProject
}

/** 与生产逻辑同构的轻量实现（stub 模块不读 env，固定网关前缀） */
export function ipfsToHttpUrl(ipfsUrl: string): string | null {
  if (!ipfsUrl || !ipfsUrl.startsWith('ipfs://')) {
    return null
  }
  try {
    const match = ipfsUrl.match(/^ipfs:(\/\/)?(ipfs\/)?(.*)$/i)
    const hash = match?.[3]
    if (!hash) {
      return null
    }
    return `https://ipfs.io/ipfs/${hash}`
  } catch {
    return null
  }
}

export function getProxiedImageUrl(originalUrl: string | null): string | null {
  if (originalUrl == null || originalUrl === '') {
    return null
  }
  if (originalUrl.startsWith('ipfs://')) {
    return ipfsToHttpUrl(originalUrl)
  }
  return originalUrl
}

export function extractOriginalImageUrl(_url: string | null): string | null {
  return null
}

export type { SafetyLevel } from '../types/graphql.js'
