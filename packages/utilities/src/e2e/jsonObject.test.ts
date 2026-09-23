import { describe, expect, it } from '@jest/globals'
import {
  decodeE2eJsonObjectFromPlaywright,
  encodeE2eJsonObjectForPlaywright,
  mergeE2eJsonObjects,
} from 'utilities/src/e2e/jsonObject'
import type { E2eJsonObject } from 'utilities/src/e2e/types'

describe('e2e jsonObject', () => {
  it('mergeE2eJsonObjects omits undefined values', () => {
    const merged = mergeE2eJsonObjects({ a: 1 }, { c: 'ok' })
    expect(merged).toEqual({ a: 1, c: 'ok' })
  })

  it('encode/decode round-trips nested E2eJsonObject for Playwright wire', () => {
    const value = {
      hash: '0xabc',
      nested: { ok: true, items: [1, 'two'] },
      empty: null,
    } satisfies E2eJsonObject
    const wire = encodeE2eJsonObjectForPlaywright(value)
    expect(decodeE2eJsonObjectFromPlaywright(wire)).toEqual(value)
  })
})
