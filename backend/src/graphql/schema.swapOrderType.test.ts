import { describe, expect, it } from '@jest/globals'
import { print } from 'graphql'
import { typeDefs } from './schema.js'

describe('GraphQL SwapOrderType schema contract', () => {
  it('includes DUTCH_V3 to match frontend activity contract', () => {
    const sdl = print(typeDefs)
    expect(sdl).toContain('enum SwapOrderType')
    expect(sdl).toContain('DUTCH_V3')
  })
})

