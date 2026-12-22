import { isAddress } from 'utilities/src/addresses'
import { WEB_RAW_GITHUB_MIRROR_PREFIX } from 'utilities/src/format/urls'

/**
 * chainId → Uniswap assets 仓库 `blockchains/{name}` 目录名。
 * 与 backend `getLogoUrlForToken`、chainInfo `assetRepoNetworkName` 对齐；修改时请同步后端或改从此处单源导入。
 */
export const CHAIN_ID_TO_ASSET_REPO_NETWORK: Record<number, string> = {
  1: 'ethereum',
  137: 'polygon',
  42161: 'arbitrum',
  10: 'optimism',
  8453: 'base',
  56: 'smartchain',
  43114: 'avalanchec',
  42220: 'celo',
  81457: 'blast',
  7777777: 'zora',
  324: 'zksync',
  130: 'unichain',
  480: 'worldcoin',
  1868: 'soneium',
  101: 'solana',
  5: 'ethereum',
  11155111: 'ethereum',
  421614: 'arbitrum',
  84532: 'base',
  196: 'ethereum',
  1301: 'ethereum',
  143: 'monad',
}

function mirrorFolderOrder(networkName: string): string[] {
  return networkName !== 'ethereum' ? ['ethereum', networkName] : ['ethereum']
}

function toMirrorWebPath(folder: string, addressCandidate: string): string {
  return `${WEB_RAW_GITHUB_MIRROR_PREFIX}Uniswap/assets/master/blockchains/${folder}/assets/${addressCandidate}/logo.png`
}

/**
 * 与 backend `getMirrorAssetLogoWebPathIfExists` 相同的候选顺序（服务端对每条路径做 `existsSync`；浏览器单次只取一条 URL 时常用首项）。
 */
export function getUniswapMirrorLogoWebPathCandidates(
  chainId: number,
  tokenAddress: string,
): string[] {
  const networkName = CHAIN_ID_TO_ASSET_REPO_NETWORK[chainId] ?? 'ethereum'
  if (!networkName || networkName === 'solana') {
    return []
  }

  const addr = isAddress(tokenAddress)
  if (!addr) {
    return []
  }

  const addressLower = addr.toLowerCase()
  const addressCandidates = addr === addressLower ? [addressLower] : [addr, addressLower]

  const folders = mirrorFolderOrder(networkName)
  const seen = new Set<string>()
  const out: string[] = []
  for (const folder of folders) {
    if (seen.has(folder)) {
      continue
    }
    seen.add(folder)
    for (const addressCandidate of addressCandidates) {
      out.push(toMirrorWebPath(folder, addressCandidate))
    }
  }
  return out
}
