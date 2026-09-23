import type { Data } from './cache'

/** Display label for OG PNG (pools/tokens). Prefer `name` from `getPool` / `getToken`; fall back to `title`. */
export function getOgDisplayName(data: Data): string {
  return data.name ?? data.title
}
