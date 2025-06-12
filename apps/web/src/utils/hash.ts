/**
 * 浏览器端安全的对象哈希实现
 * 使用 Web Crypto API 代替 Node.js crypto
 */
export async function hashObject(obj: unknown): Promise<string> {
  // 对象序列化
  const json = JSON.stringify(obj)
  // UTF-8 编码
  const enc = new TextEncoder().encode(json)
  // SHA-256 哈希
  const buf = await crypto.subtle.digest('SHA-256', enc)
  // 取前 8 字节（64 位）作为指纹
  return Array.from(new Uint8Array(buf))
    .slice(0, 8)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * 同步版本的简单哈希（DJB2）
 * 用于在 async/await 不方便使用的场景
 */
export function simpleHash(str: string): string {
  let hash = 5381
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) + str.charCodeAt(i)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}
