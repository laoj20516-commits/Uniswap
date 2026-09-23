/**
 * Typed doubles for `useUnitagByAddress` (unitag address → profile metadata).
 *
 * @module test-utils/unitagByAddressTestDoubles
 */
import type { useUnitagByAddress } from 'uniswap/src/features/unitags/hooks'
import type { ProfileMetadata, UnitagAddressResponse } from 'uniswap/src/features/unitags/types'

export type MockUnitagByAddressResult = ReturnType<typeof useUnitagByAddress>

export function createMockUnitagByAddressResult(options: {
  unitag?: UnitagAddressResponse
  loading?: boolean
  pending?: boolean
  fetching?: boolean
} = {}): MockUnitagByAddressResult {
  return {
    unitag: options.unitag,
    loading: options.loading ?? false,
    pending: options.pending ?? false,
    fetching: options.fetching ?? false,
  }
}

export function createMockUnitagIdle(): MockUnitagByAddressResult {
  return createMockUnitagByAddressResult()
}

export function createMockUnitagLoading(): MockUnitagByAddressResult {
  return createMockUnitagByAddressResult({ loading: true, pending: true, fetching: true })
}

export function createMockUnitagWithProfile(options: {
  username: string
  metadata?: ProfileMetadata
}): MockUnitagByAddressResult {
  return createMockUnitagByAddressResult({
    unitag: {
      username: options.username,
      metadata: options.metadata ?? {},
    },
  })
}
