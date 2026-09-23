import { createGqlPoolTx } from 'uniswap/src/test/fixtures/gql/poolTransactions'
import {
  Chain,
  ProtocolVersion,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { dedupePoolTransactions } from 'graphql/data/mergePoolTransactions'

describe('dedupePoolTransactions', () => {
  it('should keep one row per on-chain hash when merging protocol lists', () => {
    const chain = Chain.Ethereum
    const hash = '0xduplicate'
    const merged = dedupePoolTransactions([
      createGqlPoolTx({ chain, protocolVersion: ProtocolVersion.V2, hash, timestamp: 100 }),
      createGqlPoolTx({ chain, protocolVersion: ProtocolVersion.V3, hash, timestamp: 100 }),
      createGqlPoolTx({ chain, protocolVersion: ProtocolVersion.V4, hash, timestamp: 100 }),
    ])

    expect(merged).toHaveLength(1)
    expect(merged[0]?.protocolVersion).toBe(ProtocolVersion.V4)
  })
})
