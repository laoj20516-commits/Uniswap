/**
 * 日志用：隐藏 The Graph gateway URL 路径中的 API key 段（`/api/` 与下一 path 段之间的 token → `***`）。
 * 与 `src/scripts/generateLocalPoolsData.ts` 中 `redactSubgraphUrlForLog` 行为一致，供配置启动日志等复用。
 */
export function redactSubgraphUrlForLog(url: string): string {
  return url.replace(/(\/api\/)[^/]+(\/)/i, '$1***$2')
}
