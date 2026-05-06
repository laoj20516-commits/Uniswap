/**
 * Dev-only: Reown AppKit StorageUtil logs `console.info` when localStorage is unavailable or JSON parse fails
 * (private mode, quota, strict storage partitioning). That is expected until the user connects; it is not actionable.
 */
const REOWN_STORAGE_INFO_SUBSTRINGS = [
  'Unable to get preferred account types',
  'Unable to set preferred account types',
]

export function installDevConsoleNoiseFilters(): void {
  if (process.env.NODE_ENV !== 'development' || typeof console === 'undefined') {
    return
  }
  // Reading `console.info` for delegation; not logging.
  // eslint-disable-next-line no-console -- preserve reference before reassignment
  const originalInfo = console.info.bind(console)
  // eslint-disable-next-line no-console
  console.info = (...args: unknown[]) => {
    const head = args[0]
    if (typeof head === 'string' && REOWN_STORAGE_INFO_SUBSTRINGS.some((s) => head.includes(s))) {
      return
    }
    originalInfo(...args)
  }
}
