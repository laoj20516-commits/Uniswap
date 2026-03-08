# Validation Utilities 完整功能文档

## 概述

`validation.ts` 文件提供了完整的地址验证、规范化和管理工具函数集合，支持原生 token、稳定币、多链地址处理等功能。

## 功能模块

### 1. 类型定义

#### `AddressNormalizationResult`
地址规范化结果，包含：
- `address`: 规范化后的地址
- `isNative`: 是否为原生 token
- `isStablecoin`: 是否为稳定币
- `original`: 原始输入

#### `AddressValidationResult`
地址验证结果，包含：
- `isValid`: 是否有效
- `normalized`: 规范化后的地址（如果有效）
- `error`: 错误信息（如果无效）

#### `ContractValidationResult`
合约验证结果，包含：
- `index`: 在数组中的索引
- `isValid`: 是否有效
- `contract`: 验证后的合约（如果有效）- 使用 `ContractInput` 类型，与 GraphQL schema 保持一致
- `error`: 错误信息（如果无效）

### 2. 核心地址规范化函数

#### `normalizeAddressForCache(chain, address)`
为缓存键生成规范化地址
- 处理原生 token、稳定币符号和常规地址
- 确保缓存键一致性（EVM 小写，Solana 大小写敏感）

```typescript
normalizeAddressForCache(ChainEnum.Ethereum, 'NATIVE') 
// Returns: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'

normalizeAddressForCache(ChainEnum.Ethereum, 'USDC') 
// Returns: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
```

#### `normalizeAddressWithMetadata(chain, address)`
规范化地址并返回元数据
- 返回地址类型信息（原生 token、稳定币等）

```typescript
normalizeAddressWithMetadata(ChainEnum.Ethereum, 'NATIVE')
// Returns: { address: '0xeeee...', isNative: true, isStablecoin: false, original: 'NATIVE' }
```

#### `normalizeAddressStrict(chain, address, fieldName)`
严格规范化地址（抛出错误）
- 如果无法规范化，抛出 `ValidationError`

### 3. 批量处理函数

#### `normalizeAddressesBatch(chainAddressPairs)`
批量规范化地址
- 接受多个 `{ chain, address }` 对
- 返回 `Map<Chain, string>` 格式的结果

```typescript
const pairs = [
  { chain: ChainEnum.Ethereum, address: 'NATIVE' },
  { chain: ChainEnum.Polygon, address: 'USDC' }
]
normalizeAddressesBatch(pairs)
// Returns: Map with normalized addresses
```

#### `groupAddressesByChain(chainAddressPairs)`
按链分组地址
- 将地址按链分组，并自动去重

#### `validateContractInputsBatch(contracts)`
批量验证合约输入
- 返回详细的验证结果数组
- 包含每个合约的验证状态和错误信息

### 4. 地址比较和匹配函数

#### `compareAddresses(address1, address2, chain)`
比较两个地址是否相等
- 处理原生 token 变体
- EVM 链大小写不敏感，Solana 大小写敏感

```typescript
compareAddresses('0xABC...', '0xabc...', ChainEnum.Ethereum) // true
compareAddresses('NATIVE', '0xeeee...', ChainEnum.Ethereum) // true (both native)
```

#### `addressMatchesAny(address, addresses, chain)`
检查地址是否匹配数组中的任何地址

#### `deduplicateAddresses(addresses, chain)`
去重地址数组
- 处理原生 token 变体和大小写差异

### 5. 地址过滤和验证函数

#### `filterValidAddresses(addresses, chain)`
过滤有效地址
- 返回通过验证的地址数组

#### `areAllAddressesValid(addresses, chain)`
检查所有地址是否有效
- 返回 `true` 仅当所有地址都有效

#### `getInvalidAddresses(addresses, chain)`
获取无效地址
- 返回未通过验证的地址数组

#### `validateAddressSafe(address, chain)`
安全验证地址（不抛出错误）
- 返回 `AddressValidationResult` 对象

### 6. 地址工具函数

#### `formatAddressDisplay(address, prefixLength, suffixLength)`
格式化地址显示
- 返回缩短格式（如 `0x1234...5678`）

```typescript
formatAddressDisplay('0x1234567890abcdef1234567890abcdef12345678')
// Returns: '0x1234...5678'
```

#### `isZeroAddress(address)`
检查是否为零地址
- 检测 `0x0000...` 或后端原生地址

#### `isContractAddress(address, chain)`
检查是否为合约地址
- 排除原生 token 和零地址

#### `getAddressVariants(chain, address)`
获取所有地址变体
- 包括原生 token 变体、稳定币地址等
- 用于搜索操作

### 7. Token ID 处理函数

#### `parseTokenId(tokenId)`
解析 Token ID（异步）
- 从 `"chainId:address"` 格式提取链和地址

```typescript
await parseTokenId('1:0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee')
// Returns: { chain: 'ETHEREUM', address: '0xeeee...' }
```

#### `createTokenId(chain, address)`
创建 Token ID
- 格式化为 `"chainId:address"` 格式

```typescript
createTokenId(ChainEnum.Ethereum, '0xeeee...')
// Returns: '1:0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
```

## 使用示例

### 示例 1: 批量规范化地址用于缓存

```typescript
import { normalizeAddressesBatch, groupAddressesByChain } from './validation.js'

const pairs = [
  { chain: ChainEnum.Ethereum, address: 'NATIVE' },
  { chain: ChainEnum.Ethereum, address: 'USDC' },
  { chain: ChainEnum.Polygon, address: '0x123...' }
]

// 批量规范化
const normalized = normalizeAddressesBatch(pairs)

// 按链分组
const grouped = groupAddressesByChain(pairs)
```

### 示例 2: 安全验证地址

```typescript
import { validateAddressSafe, normalizeAddressWithMetadata } from './validation.js'

// 安全验证（不抛出错误）
const result = validateAddressSafe('0x123...', ChainEnum.Ethereum)
if (result.isValid) {
  console.log('Valid address:', result.normalized)
} else {
  console.error('Invalid address:', result.error)
}

// 获取地址元数据
const metadata = normalizeAddressWithMetadata(ChainEnum.Ethereum, 'USDC')
console.log('Is stablecoin:', metadata?.isStablecoin) // true
```

### 示例 3: 地址比较和去重

```typescript
import { compareAddresses, deduplicateAddresses } from './validation.js'

// 比较地址
const isEqual = compareAddresses('NATIVE', '0xeeee...', ChainEnum.Ethereum) // true

// 去重地址数组
const addresses = ['0xABC...', '0xabc...', 'NATIVE', '0xeeee...']
const unique = deduplicateAddresses(addresses, ChainEnum.Ethereum)
// Returns: ['0xabc...', '0xeeee...'] (去重后)
```

### 示例 4: 批量验证合约

```typescript
import { validateContractInputsBatch } from './validation.js'

const contracts = [
  { chain: 'ETHEREUM', address: 'NATIVE' },
  { chain: 'ETHEREUM', address: 'USDC' },
  { chain: 'INVALID', address: '0x123...' }
]

const results = validateContractInputsBatch(contracts)
results.forEach(result => {
  if (result.isValid) {
    console.log(`Contract ${result.index}: ${result.chain}:${result.address}`)
  } else {
    console.error(`Contract ${result.index}: ${result.error}`)
  }
})
```

## 性能优化

### 批量处理
- `normalizeAddressesBatch`: 批量规范化，减少重复计算
- `groupAddressesByChain`: 按链分组，优化查询性能

### 缓存友好
- `normalizeAddressForCache`: 专门为缓存键设计，确保一致性
- `normalizeAddressStrict`: 严格验证，适合缓存键生成

### 早期验证
- `validateAddressSafe`: 不抛出错误，适合批量处理
- `areAllAddressesValid`: 快速检查所有地址是否有效

## 最佳实践

1. **缓存键生成**: 使用 `normalizeAddressForCache` 确保一致性
2. **批量处理**: 使用批量函数减少重复计算
3. **错误处理**: 使用 `validateAddressSafe` 避免异常中断
4. **地址比较**: 使用 `compareAddresses` 处理变体
5. **去重操作**: 使用 `deduplicateAddresses` 处理重复地址

## 相关文件

- `server/src/constants/chainAddresses.ts` - 地址常量定义
- `server/src/graphql/utils/CacheKeyBuilder.ts` - 缓存键构建器
- `server/src/graphql/resolvers/QueryResolver.ts` - Token 查询 resolver

