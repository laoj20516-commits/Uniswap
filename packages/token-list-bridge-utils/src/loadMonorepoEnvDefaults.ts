/**
 * Load monorepo root `scripts/load-env-defaults.cjs` without `import.meta`
 * (avoids TS1343 / ts-jest module quirks when workspace packages are type-checked with backend tests).
 */
import { createRequire } from 'module'
import { existsSync } from 'fs'
import { dirname, join } from 'path'

export function loadMonorepoEnvDefaultsFromDisk(): void {
  let dir = process.cwd()
  for (let i = 0; i < 14; i++) {
    const anchor = join(dir, 'scripts', 'load-env-defaults.cjs')
    if (existsSync(anchor)) {
      const cjsRequire = createRequire(anchor)
      const load = cjsRequire(anchor) as () => void
      if (typeof load === 'function') {
        load()
      }
      return
    }
    const parent = dirname(dir)
    if (parent === dir) {
      break
    }
    dir = parent
  }
}
