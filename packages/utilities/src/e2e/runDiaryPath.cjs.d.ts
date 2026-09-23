export const PLAYWRIGHT_DIARY_POINTER_REL: string

export function isPlaywrightE2eRuntime(env?: NodeJS.ProcessEnv): boolean

export function isPlaywrightWarmStackReuseEnv(env?: NodeJS.ProcessEnv): boolean

export function resolveRepoRootFromCwd(cwd?: string): string

export function readPlaywrightRunDirFromPointer(repoRoot?: string): string | null

export function hasPlaywrightBackendDiaryArtifacts(runDir: string): boolean

export type WarmStackPlaywrightRunDirResolution = {
  runDir: string
  source: 'env' | 'pointer' | 'env+pointer'
  ignoredStaleEnv?: string
}

export function resolveWarmStackPlaywrightRunDir(
  env?: NodeJS.ProcessEnv,
  repoRoot?: string,
): WarmStackPlaywrightRunDirResolution | null

export function healStolenPlaywrightRunDiaryPointer(
  resolution: WarmStackPlaywrightRunDirResolution,
): WarmStackPlaywrightRunDirResolution

export function findNewestPlaywrightBackendDiaryRunDir(repoRoot?: string): string | null

export function resolvePlaywrightRunDiaryRunDirForReuse(
  env?: NodeJS.ProcessEnv,
  repoRoot?: string,
): WarmStackPlaywrightRunDirResolution | null

export function resolvePlaywrightRunDiaryRunDir(
  env?: NodeJS.ProcessEnv,
  repoRoot?: string,
): string | null

export function writePlaywrightRunDiaryPointer(runDir: string, repoRoot?: string): void

export function resolvePlaywrightRunDiaryBackendLogPath(
  env?: NodeJS.ProcessEnv,
  repoRoot?: string,
): string | null

export function resolvePlaywrightRunDiaryTracesDir(
  env?: NodeJS.ProcessEnv,
  repoRoot?: string,
): string | null
