/**
 * Mirrors `@uniswap/universal-router-sdk` 5.11.3 `UniversalRouterVersion`.
 * Backend NodeNext + Yarn does not always resolve that package's types (TS2307).
 */
export enum UniversalRouterVersion {
  V1_2 = '1.2',
  V2_0 = '2.0',
  V2_2_0 = '2.2.0',
}

export function mapUniversalRouterVersionForSor(
  version: '1.2' | '2.0' | '2.2.0' | undefined,
): UniversalRouterVersion {
  if (version === '1.2') {
    return UniversalRouterVersion.V1_2
  }
  if (version === '2.2.0') {
    return UniversalRouterVersion.V2_2_0
  }
  return UniversalRouterVersion.V2_0
}
