/**
 * Env for spawning Jest: raise V8 heap so parallel backend suites do not hit ~4GiB default limit.
 * If NODE_OPTIONS already includes --max-old-space-size, it is left unchanged.
 */
export function jestChildEnv() {
  const existing = process.env.NODE_OPTIONS ?? ''
  if (/--max-old-space-size=\d+/.test(existing)) {
    return process.env
  }
  const extra = '--max-old-space-size=8192'
  return {
    ...process.env,
    NODE_OPTIONS: existing.trim() ? `${existing.trim()} ${extra}` : extra,
  }
}
