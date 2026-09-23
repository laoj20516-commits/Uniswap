/**
 * Typed TanStack Query doubles for `useENSAvatar` (on-chain ENS avatar lookup).
 *
 * @module test-utils/ensAvatarQueryTestDoubles
 */
import type { useENSAvatar } from 'uniswap/src/features/ens/api'
import {
  createMockQueryLoading,
  createMockQuerySuccess,
} from 'test-utils/reactQueryTestDoubles'

export type MockEnsAvatarQueryResult = ReturnType<typeof useENSAvatar>

/** Resolved with no avatar URL (`data: null`). */
export function createMockEnsAvatarIdle(): MockEnsAvatarQueryResult {
  return createMockQuerySuccess<string | null>(null)
}

/** In-flight ENS avatar lookup. */
export function createMockEnsAvatarLoading(): MockEnsAvatarQueryResult {
  return createMockQueryLoading<string | null>()
}

/** Resolved with an avatar URL. */
export function createMockEnsAvatarWithUrl(url: string): MockEnsAvatarQueryResult {
  return createMockQuerySuccess<string | null>(url)
}
