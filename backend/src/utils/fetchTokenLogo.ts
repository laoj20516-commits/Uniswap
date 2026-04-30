import axios from 'axios';
import fs from 'fs';
import path from 'path';

const CACHE_ROOT = path.resolve(process.cwd(), 'cache/token-images');

/** 磁盘缓存默认最大存活时间：7 天（毫秒），超期文件在 cleanup 时删除 */
const DEFAULT_DISK_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export async function fetchTokenLogo(chain: string, addr: string) {
  const lower = addr.toLowerCase();

  // 1. try cache
  const cached = path.resolve(CACHE_ROOT, chain, `${lower}.png`);
  if (fs.existsSync(cached)) {return fs.readFileSync(cached);}

  // 2. Uniswap repo
  try {
    const url = `https://raw.githubusercontent.com/Uniswap/interface/main/public/img/token/${chain}/${lower}.png`;
    return (await axios.get(url, { responseType: 'arraybuffer' })).data;
  } catch {
    /* Uniswap repo miss — try Trust Wallet */
  }

  // 3. trust wallet
  try {
    const url = `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/${chain}/assets/${lower}/logo.png`;
    return (await axios.get(url, { responseType: 'arraybuffer' })).data;
  } catch {
    /* Trust Wallet miss — use placeholder */
  }

  // 4. fallback SVG placeholder
  return Buffer.from(generatePlaceholderSVG(lower));
}

/**
 * 清理过期的 token logo 磁盘缓存（cache/token-images 下超过 maxAgeMs 的文件）。
 * 供 CacheCleanupManager 定期调用，与 Image 缓存策略一致。
 * @param maxAgeMs 最大存活时间（毫秒），默认 7 天
 * @returns 删除的文件数量
 */
export function cleanupTokenLogoDiskCache(maxAgeMs: number = DEFAULT_DISK_CACHE_MAX_AGE_MS): number {
  if (!fs.existsSync(CACHE_ROOT)) {return 0;}
  const now = Date.now();
  let deleted = 0;
  try {
    const chains = fs.readdirSync(CACHE_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory());
    for (const chainDir of chains) {
      const chainPath = path.join(CACHE_ROOT, chainDir.name);
      const files = fs.readdirSync(chainPath, { withFileTypes: true }).filter((f) => f.isFile());
      for (const f of files) {
        const filePath = path.join(chainPath, f.name);
        try {
          const stat = fs.statSync(filePath);
          if (now - stat.mtimeMs > maxAgeMs) {
            fs.unlinkSync(filePath);
            deleted++;
          }
        } catch {
          // 单文件失败不中断
        }
      }
    }
  } catch {
    // 目录不可读等忽略
  }
  return deleted;
}

function generatePlaceholderSVG(addr: string) {
  // 简单彩色圆圈+首字母
  const color = '#' + addr.slice(2, 8);
  const letter = addr[2].toUpperCase();
  return `
    <svg width="120" height="120" xmlns="http://www.w3.org/2000/svg">
      <circle cx="60" cy="60" r="60" fill="${color}" />
      <text x="50%" y="60%" text-anchor="middle" font-size="64" fill="#fff" font-family="Arial" dy=".3em">${letter}</text>
    </svg>
  `;
}
