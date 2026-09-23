import { setupSharedApolloCache } from 'uniswap/src/data/cache'
import {
  Chain,
  ProtocolVersion,
  V4TokenTransactionsDocument,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  createGqlPoolTx,
  createGqlTokenProtocolTransactionsResult,
} from 'uniswap/src/test/fixtures/gql/poolTransactions'

describe('setupSharedApolloCache Token transaction fields', () => {
  const tokenAddress = '0xaf88d065e77c8cc2239327c5edb3a432268c5831'
  const listVariables = {
    chain: Chain.Arbitrum,
    address: tokenAddress,
    first: 25,
  }

  it('should merge Token.v4Transactions across writes with the same first arg (invariant #14)', () => {
    const cache = setupSharedApolloCache()
    const tx1 = createGqlPoolTx({
      chain: Chain.Arbitrum,
      protocolVersion: ProtocolVersion.V4,
      timestamp: 3_849_984_4,
      hash: '0xba1df908ad40a7a037dd3b33bc07ca90cd3ddc08eae1fee81e42241d9439fc0d',
    })
    const tx2 = createGqlPoolTx({
      chain: Chain.Arbitrum,
      protocolVersion: ProtocolVersion.V4,
      timestamp: 3_849_984_0,
      hash: '0xa103a7bd47c1cd273aaaa3597a57b60263bd17cb8b9e5dc60cc69822457df729',
    })

    cache.writeQuery({
      query: V4TokenTransactionsDocument,
      variables: listVariables,
      data: createGqlTokenProtocolTransactionsResult({
        chain: Chain.Arbitrum,
        address: tokenAddress,
        txField: 'v4Transactions',
        transactions: [tx1],
      }).data,
    })

    cache.writeQuery({
      query: V4TokenTransactionsDocument,
      variables: { ...listVariables, cursor: tx1.timestamp },
      data: createGqlTokenProtocolTransactionsResult({
        chain: Chain.Arbitrum,
        address: tokenAddress,
        txField: 'v4Transactions',
        transactions: [tx1, tx2],
      }).data,
    })

    const read = cache.readQuery<{
      token?: { v4Transactions?: { id: string }[] }
    }>({
      query: V4TokenTransactionsDocument,
      variables: listVariables,
    })

    expect(read?.token?.v4Transactions?.map((tx) => tx.id)).toEqual([tx1.id, tx2.id])
  })
})
