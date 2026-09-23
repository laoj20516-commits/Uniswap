/**
 * Stable-ish hash for React Query / memo keys.
 */
export function hashKey(value: unknown): string {
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}
