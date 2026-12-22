import type { ApolloCache, NormalizedCacheObject } from '@apollo/client'

/** Minimal Apollo cache stub when tests only call `readQuery`. */
export function createMockApolloCacheWithReadQuery(
  readQuery: ApolloCache<NormalizedCacheObject>['readQuery'],
): ApolloCache<NormalizedCacheObject> {
  return { readQuery } as ApolloCache<NormalizedCacheObject>
}
