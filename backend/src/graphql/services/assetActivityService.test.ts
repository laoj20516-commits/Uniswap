import { describe, expect, it } from '@jest/globals'
import { GraphQLTypename } from '../../types/graphql.js'
import {
  compareAssetActivitiesNewestFirst,
  decodeAssetActivityCursor,
  encodeAssetActivityCursor,
  isAssetActivityWithValidDetails,
  paginateAssetActivitiesConnectionWithValidDetails,
  paginateAssetActivitiesWithValidDetails,
  resolveAssetActivityConnectionTxFetchFirst,
  resolveAssetActivityTxFetchFirst,
} from './assetActivityService.js'

describe('isAssetActivityWithValidDetails', () => {
  it('returns false when details is missing or not an object', () => {
    expect(isAssetActivityWithValidDetails(null)).toBe(false)
    expect(isAssetActivityWithValidDetails(undefined)).toBe(false)
    expect(isAssetActivityWithValidDetails({ id: 'a' } as never)).toBe(false)
    expect(isAssetActivityWithValidDetails({ details: null } as never)).toBe(false)
  })

  it('returns true when details is a non-null object', () => {
    const details = {
      id: 'td',
      type: 'SWAP',
      assetChanges: [],
      from: '0x1',
      to: '0x2',
      hash: '0xh',
      status: 'CONFIRMED',
      transactionStatus: 'CONFIRMED',
      nonce: 0,
      __typename: GraphQLTypename.TransactionDetails,
    }
    expect(
      isAssetActivityWithValidDetails({
        id: 'act',
        details,
        __typename: 'AssetActivity',
      } as never),
    ).toBe(true)
  })
})

describe('resolveAssetActivityTxFetchFirst', () => {
  it('grows with page and caps at 1000', () => {
    expect(resolveAssetActivityTxFetchFirst(1, 25)).toBe(100)
    expect(resolveAssetActivityTxFetchFirst(2, 25)).toBe(200)
    expect(resolveAssetActivityTxFetchFirst(100, 25)).toBe(1000)
  })
})

describe('paginateAssetActivitiesWithValidDetails', () => {
  const td = {
    id: 'td',
    type: 'SWAP',
    assetChanges: [],
    from: '0x1',
    to: '0x2',
    hash: '0xh',
    status: 'CONFIRMED',
    transactionStatus: 'CONFIRMED',
    nonce: 0,
    __typename: GraphQLTypename.TransactionDetails,
  }
  const act = (id: string, ts = 1) =>
    ({ id, details: td, timestamp: ts, __typename: 'AssetActivity' }) as never

  it('skips invalid rows and fills page from valid-only stream', () => {
    // Newest-first with id tie-break: d > c > b > a at same timestamp
    const list = [act('d'), { id: 'bad' } as never, act('c'), act('b'), { id: 'bad2' } as never, act('a')]
    expect(paginateAssetActivitiesWithValidDetails(list, 1, 2).map((x) => x.id)).toEqual(['d', 'c'])
    expect(paginateAssetActivitiesWithValidDetails(list, 2, 2).map((x) => x.id)).toEqual(['b', 'a'])
  })

  it('returns empty when no valid items in window', () => {
    expect(paginateAssetActivitiesWithValidDetails([{ id: 'bad' } as never], 1, 5)).toEqual([])
  })
})

describe('compareAssetActivitiesNewestFirst', () => {
  const td = {
    id: 'td',
    type: 'SWAP',
    assetChanges: [],
    from: '0x1',
    to: '0x2',
    hash: '0xh',
    status: 'CONFIRMED',
    transactionStatus: 'CONFIRMED',
    nonce: 0,
    __typename: GraphQLTypename.TransactionDetails,
  }
  const act = (id: string, ts: number) =>
    ({ id, details: td, timestamp: ts, __typename: 'AssetActivity' }) as never

  it('orders by timestamp desc then id desc', () => {
    expect(compareAssetActivitiesNewestFirst(act('a', 2), act('b', 3))).toBeGreaterThan(0)
    expect(compareAssetActivitiesNewestFirst(act('z', 1), act('a', 1))).toBeLessThan(0)
  })
})

describe('encodeAssetActivityCursor / decodeAssetActivityCursor', () => {
  it('round-trips and returns null for invalid input', () => {
    const a = { id: 'x', timestamp: 42, details: {}, __typename: 'AssetActivity' } as never
    const c = encodeAssetActivityCursor(a)
    expect(decodeAssetActivityCursor(c)).toEqual({ t: 42, id: 'x' })
    expect(decodeAssetActivityCursor(null)).toBe(null)
    expect(decodeAssetActivityCursor('')).toBe(null)
    expect(decodeAssetActivityCursor('not-valid-base64!!!')).toBe(null)
  })
})

describe('resolveAssetActivityConnectionTxFetchFirst', () => {
  it('matches base when no after and increases cap when after is used', () => {
    expect(resolveAssetActivityConnectionTxFetchFirst(25, false)).toBe(resolveAssetActivityTxFetchFirst(1, 25))
    expect(resolveAssetActivityConnectionTxFetchFirst(25, true)).toBeGreaterThanOrEqual(
      resolveAssetActivityTxFetchFirst(1, 25),
    )
  })
})

describe('paginateAssetActivitiesConnectionWithValidDetails', () => {
  const td = {
    id: 'td',
    type: 'SWAP',
    assetChanges: [],
    from: '0x1',
    to: '0x2',
    hash: '0xh',
    status: 'CONFIRMED',
    transactionStatus: 'CONFIRMED',
    nonce: 0,
    __typename: GraphQLTypename.TransactionDetails,
  }
  const act = (id: string, ts = 1) =>
    ({ id, details: td, timestamp: ts, __typename: 'AssetActivity' }) as never

  it('returns first page and endCursor for next after', () => {
    const list = [act('d'), act('c'), act('b'), act('a')]
    const p1 = paginateAssetActivitiesConnectionWithValidDetails(list, { after: undefined, first: 2 })
    expect(p1.edges.map((e) => e.node.id)).toEqual(['d', 'c'])
    expect(p1.pageInfo.hasNextPage).toBe(true)
    expect(p1.pageInfo.hasPreviousPage).toBe(false)
    const p2 = paginateAssetActivitiesConnectionWithValidDetails(list, { after: p1.pageInfo.endCursor, first: 2 })
    expect(p2.edges.map((e) => e.node.id)).toEqual(['b', 'a'])
    expect(p2.pageInfo.hasNextPage).toBe(false)
    expect(p2.pageInfo.hasPreviousPage).toBe(true)
  })
})
