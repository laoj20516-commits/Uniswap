import {
  isConnectRestExploreFixtureActive,
  shouldServeExploreConnectRestFixtureForChainId,
} from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'
import {
  coerceConnectRestFixtureFileList,
  useConnectRestFixtureFileIndex,
} from 'uniswap/src/data/rest/fixtures/useConnectRestFixtureFileIndex'

export const POOLS_FIXTURE_MISSING_ERROR_CODE = 'POOLS_FIXTURE_MISSING'

/** Fixture branch only runs when basename is indexed; still assert for lint/runtime parity. */
export function requirePoolsFixtureBasename(basename: string | null): string {
  if (!basename) {
    throw new Error('Pools fixture query requires a non-empty basename')
  }
  return basename
}

export function isPoolsFixtureMissingError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '')
  return message.startsWith(`${POOLS_FIXTURE_MISSING_ERROR_CODE}:`)
}

export function useExploreRestFixtureBranch(
  chainId: string | undefined,
  liveEnabled: boolean,
): {
  useFixtureBranch: boolean
  useLiveBranch: boolean
} {
  const useFixtureBranch = shouldServeExploreConnectRestFixtureForChainId(chainId)
  return {
    useFixtureBranch,
    useLiveBranch: !useFixtureBranch && liveEnabled,
  }
}

export function useRestFixtureIndexState(): {
  fixtureActive: boolean
  isReady: boolean
  fixtureFiles: string[]
} {
  const fixtureActive = isConnectRestExploreFixtureActive()
  const { isReady, files } = useConnectRestFixtureFileIndex()
  return {
    fixtureActive,
    isReady,
    fixtureFiles: coerceConnectRestFixtureFileList(files),
  }
}

export function usePoolsRestFixtureBranch(
  basename: string | null,
  liveEnabled: boolean,
): {
  useFixtureBranch: boolean
  useLiveBranch: boolean
  missingFixture: boolean
  missingFixtureMessage?: string
} {
  const { fixtureActive, isReady, fixtureFiles } = useRestFixtureIndexState()
  const inIndex = !!(basename && fixtureFiles.includes(basename))
  const useFixtureBranch = !!(liveEnabled && fixtureActive && isReady && inIndex)
  // Pools data path is fixture-only when fixture mode is enabled.
  // This avoids unstable live fallback payloads that break list rendering consistency.
  const useLiveBranch = !!(liveEnabled && !fixtureActive)
  const missingFixture = !!(liveEnabled && fixtureActive && isReady && (!basename || !inIndex))
  const missingFixtureMessage = missingFixture
    ? `${POOLS_FIXTURE_MISSING_ERROR_CODE}:${basename ?? '(empty basename)'}`
    : undefined
  return { useFixtureBranch, useLiveBranch, missingFixture, missingFixtureMessage }
}
