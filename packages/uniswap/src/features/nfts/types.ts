import type {
  NftAsset,
  NftBalanceConnection,
  NftsQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

/** Portfolio.nftBalances is NftBalanceConnection (paginated); fallback for legacy array shape. */
type PortfolioNftBalances = NonNullable<NonNullable<NftsQuery['portfolios']>[0]>['nftBalances']

/** One NFT balance node from Portfolio.nftBalances (connection edges[].node or legacy array element). */
type NftBalanceNode = PortfolioNftBalances extends NftBalanceConnection
  ? NonNullable<PortfolioNftBalances>['edges'][number]['node']
  : PortfolioNftBalances extends Array<infer E>
    ? E
    : never

export type GQLNftAsset = NonNullable<NftBalanceNode>['ownedAsset']

/** Minimal shape needed to render NFT name and images in UI components. */
export type NftDisplayAsset = Pick<NftAsset, 'name' | 'image' | 'collection'>
