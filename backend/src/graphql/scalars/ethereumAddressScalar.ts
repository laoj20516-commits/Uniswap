/**
 * GraphQL 自定义标量：EthereumAddress（0x + 40 hex）
 * 解析与内部一致用小写；序列化到客户端使用 EIP-55 checksum（与 ethers / 前端 checksummed 常量对齐）。
 */
import { getAddress } from '@ethersproject/address'
import { GraphQLScalarType, Kind, type ValueNode } from 'graphql'

const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/

function parseToLowerAddress(value: unknown, method: string): string {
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
  description: '20-byte EVM address as 0x-prefixed 40-character hex (EIP-55 checksum in serialized responses)',
  serialize(value: unknown) {
    const lower = parseToLowerAddress(value, 'serialize')
    return getAddress(lower)
  },
  parseValue(value: unknown) {
    return parseToLowerAddress(value, 'parseValue')
  },
  parseLiteral(ast: ValueNode) {
    if (ast.kind !== Kind.STRING) {
      throw new TypeError('EthereumAddress parseLiteral: expected string literal')
    }
    return parseToLowerAddress(ast.value, 'parseLiteral')
  },
})
