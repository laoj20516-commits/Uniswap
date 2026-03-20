/**
 * 已知已下载到 public/web 的图片域名（copy-token-logos 同步的 URL 结构目录）
 * 前端优先使用 /web/{host}{pathname} 直接加载，无需经过 image-proxy
 */
/** 路径与 downloadLandingSeadnImages / copy-token-logos 存储一致；需保证 apps/web/public/web/{host} 下已同步 */
const LOCAL_WEB_IMAGE_HOSTS = [
  'raw.githubusercontent.com',
  'coin-images.coingecko.com',
  'assets.coingecko.com',
  'ethereum-optimism.github.io',
  'assets.kraken.com',
  'dynamic-assets.coinbase.com',
  'i.seadn.io',
]

/**
 * 将远程 URL 转为 /web/ 本地路径（与 apps/web/public/web/{host} 实际目录一致）
 * raw.githubusercontent.com：路径中 0x 地址段转为小写，与同步后的目录名一致
 */
function toLocalWebPath(url: string): string | null {
  try {
    const u = new URL(url)
    if (!LOCAL_WEB_IMAGE_HOSTS.includes(u.hostname)) {
      return null
    }
    let pathname = u.pathname.startsWith('/') ? u.pathname : `/${u.pathname}`

    // raw.githubusercontent.com 同步后目录为小写地址，如 .../assets/0x4200...06/logo.png
    if (u.hostname === 'raw.githubusercontent.com') {
      pathname = pathname.replace(/\/assets\/(0x[a-fA-F0-9]+)(\/|$)/g, (_, addr, rest) => `/assets/${addr.toLowerCase()}${rest}`)
    }

    return `/web/${u.hostname}${pathname}`
  } catch {
    return null
  }
}

/**
 * 将图片 URL 转换为代理 URL（解决 CORS 问题）
 * 如果 URL 已经是代理 URL 或本地 URL，则直接返回
 *
 * 优先级：
 * 1. 同源且 path 为 /web/ 的 URL → 直接返回 pathname，不走代理
 * 2. 已知已下载域名 → /web/{host}{pathname}（直接使用 public/web 静态文件）
 * 3. REACT_APP_USE_LOCAL_TOKEN_LOGOS + chainId/address → /web/token-logos/{chainId}_{address}.png
 * 4. 其他 → /api/image-proxy?url=...
 */
export type GetProxiedImageUrlOptions = {
  chainId?: number
  address?: string
}

export function getProxiedImageUrl(
  originalUrl: string | null | undefined,
  options?: GetProxiedImageUrlOptions,
): string | null {
  if (!originalUrl) {
    return null
  }

  // 如果已经是代理 URL 或本地 URL，直接返回
  if (originalUrl.includes('/api/image-proxy') || originalUrl.startsWith('/') || originalUrl.startsWith('data:')) {
    return originalUrl
  }

  // 同源资源（如 https://localhost:3000/web/token-logos/logo.png）直接使用 pathname，不走代理
  if (originalUrl.startsWith('http://') || originalUrl.startsWith('https://')) {
    try {
      const u = new URL(originalUrl)
      const isSameOrigin =
        typeof window !== 'undefined' && window.location.origin && u.origin === window.location.origin
      if (isSameOrigin && u.pathname.startsWith('/web/')) {
        return u.pathname
      }
    } catch {
      // 忽略解析失败，继续后续逻辑
    }
  }

  // 优先使用已同步的 /web/ 静态文件（raw.githubusercontent.com、coin-images.coingecko.com 等）
  if (originalUrl.startsWith('http://') || originalUrl.startsWith('https://')) {
    const localPath = toLocalWebPath(originalUrl)
    if (localPath) {
      return localPath
    }
  }

  // 使用本地 token-logos 目录，无需后端 image-proxy
  if (
    typeof process !== 'undefined' &&
    process.env?.REACT_APP_USE_LOCAL_TOKEN_LOGOS === 'true' &&
    options?.chainId != null &&
    options?.address
  ) {
    const addr = options.address.toLowerCase()
    return `/web/token-logos/${options.chainId}_${addr}.png`
  }

  // 转换为代理 URL
  const encodedUrl = encodeURIComponent(originalUrl)
  return `/api/image-proxy?url=${encodedUrl}`
}

