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

export function ipfsToHttpUrl(_ipfsUrl: string): string | null {
  return null
}

export function getProxiedImageUrl(_originalUrl: string | null): string | null {
  return null
}

export function extractOriginalImageUrl(_url: string | null): string | null {
  return null
}

export type { SafetyLevel } from '../types/graphql.js'
