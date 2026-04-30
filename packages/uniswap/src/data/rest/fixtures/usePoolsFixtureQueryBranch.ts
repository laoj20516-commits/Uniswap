import { isConnectRestExploreFixtureActive } from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'
import {
  coerceConnectRestFixtureFileList,
  useConnectRestFixtureFileIndex,
} from 'uniswap/src/data/rest/fixtures/useConnectRestFixtureFileIndex'

/**
 * Chooses TanStack fixture vs Connect live branch for PoolsService hooks.
 * When fixture mode is on, waits for `_fixture-index.json` before enabling either branch (avoids live→fixture flash).
 */
export function usePoolsFixtureQueryBranch(
  basename: string | null,
  liveEnabled: boolean,
): { useFixtureBranch: boolean; useLiveBranch: boolean } {
  const fixtureActive = isConnectRestExploreFixtureActive()
  const { isReady, files } = useConnectRestFixtureFileIndex()
  const fileList = files === undefined ? undefined : coerceConnectRestFixtureFileList(files)
  const inIndex = !!(basename && fileList?.includes(basename))

  const useFixtureBranch = !!(liveEnabled && fixtureActive && isReady && inIndex)
  const useLiveBranch = !!(
    liveEnabled &&
    (!fixtureActive || (isReady && (!basename || !inIndex)))
  )

  return { useFixtureBranch, useLiveBranch }
}
