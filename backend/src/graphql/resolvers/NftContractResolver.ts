/**
 * Nft Contract Resolver
 *
 * Resolves NftContract type fields (implements IContract: chain, address).
 * chain 走 chainService 规范化，保证返回合法 Chain 枚举。
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { resolveContractId, resolveContractChain } from '../services/contractService.js'

export const NftContractResolvers = {
  NftContract: {
    id: (parent: { id?: string; chain?: string; address?: string }) =>
      (parent?.id ?? resolveContractId((parent?.chain ?? 'ETHEREUM') as import('../../types/graphql.js').Chain, parent?.address, { separator: '_' })) as unknown as ResolversParentTypes['NftContract']['id'],
    chain: (parent: { chain?: string }) =>
      resolveContractChain(parent?.chain, 'NftContract.chain') as unknown as ResolversParentTypes['NftContract']['chain'],
    address: (parent: { address?: string }) => parent?.address as unknown as ResolversParentTypes['NftContract']['address'],
  },
}

