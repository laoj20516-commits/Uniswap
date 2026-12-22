/**
 * Env for spawning Jest: raise V8 heap so parallel backend suites do not hit ~4GiB default limit.
 * If NODE_OPTIONS already includes --max-old-space-size, it is left unchanged.
 *
 * @param {Record<string, string | undefined>} [overrides] merged into child env (e.g. integration flags)
 */
export function jestChildEnv(overrides = {}) {
  const existing = process.env.NODE_OPTIONS ?? ''
  const base = /--max-old-space-size=\d+/.test(existing)
    ? process.env
    : {
        ...process.env,
        NODE_OPTIONS: existing.trim()
          ? `${existing.trim()} --max-old-space-size=8192`
          : '--max-old-space-size=8192',
      }
  return {
    ...base,
    ...overrides,
    /** Jest worker：避免 .env.defaults 把 NODE_ENV 拉成 development，并跳过 env 启动日志 */
    NODE_ENV: overrides.NODE_ENV ?? 'test',
    BACKEND_CLI_QUIET_STARTUP: overrides.BACKEND_CLI_QUIET_STARTUP ?? '1',
  }
}
