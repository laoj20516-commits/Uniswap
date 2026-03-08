import axios from 'axios';
import fs from 'fs';
import path from 'path';

const CACHE_ROOT = path.resolve(process.cwd(), 'cache/token-images');

export async function fetchTokenLogo(chain: string, addr: string) {
  const lower = addr.toLowerCase();

  // 1. try cache
  const cached = path.resolve(CACHE_ROOT, chain, `${lower}.png`);
  if (fs.existsSync(cached)) return fs.readFileSync(cached);

  // 2. Uniswap repo
  try {
    const url = `https://raw.githubusercontent.com/Uniswap/interface/main/public/img/token/${chain}/${lower}.png`;
    return (await axios.get(url, { responseType: 'arraybuffer' })).data;
  } catch {}

  // 3. trust wallet
  try {
    const url = `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/${chain}/assets/${lower}/logo.png`;
    return (await axios.get(url, { responseType: 'arraybuffer' })).data;
  } catch {}

  // 4. fallback SVG placeholder
  return Buffer.from(generatePlaceholderSVG(lower));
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
