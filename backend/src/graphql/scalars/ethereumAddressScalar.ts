/**
 * GraphQL 自定义标量：EthereumAddress（0x + 40 hex）
 */
import { GraphQLScalarType, Kind, type ValueNode } from 'graphql'

const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/

function assertAddress(value: unknown, method: string): string {
  if (typeof value !== 'string') {
    throw new TypeError(`EthereumAddress ${method}: expected string`)
  }
  const t = value.trim()
  if (!EVM_ADDRESS.test(t)) {
    throw new TypeError(`EthereumAddress ${method}: invalid EVM address format`)
  }
  return t.toLowerCase()
}

export const EthereumAddressScalar = new GraphQLScalarType({
  name: 'EthereumAddress',
  description: '20-byte EVM address as 0x-prefixed 40-character hex (lowercase in outputs)',
  serialize(value: unknown) {
    return assertAddress(value, 'serialize')
  },
  parseValue(value: unknown) {
    return assertAddress(value, 'parseValue')
  },
  parseLiteral(ast: ValueNode) {
    if (ast.kind !== Kind.STRING) {
      throw new TypeError('EthereumAddress parseLiteral: expected string literal')
    }
    return assertAddress(ast.value, 'parseLiteral')
  },
})
