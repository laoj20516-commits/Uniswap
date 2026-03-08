# 使用 GraphQLResolveInfo (info) 参数示例

## 为什么使用 `info` 参数？

`info` 参数（`GraphQLResolveInfo` 类型）包含查询的元信息，可以用于：

1. **字段选择优化**：根据请求的字段决定加载哪些数据
2. **数据源验证**：验证数据源是否包含所有请求的字段
3. **性能优化**：只加载需要的嵌套数据
4. **权限控制**：根据请求的字段决定权限级别

## 工具函数

我们提供了 `extractFieldsFromInfo` 工具函数来从 `info` 中提取字段：

```typescript
import { GraphQLResolveInfo } from 'graphql'
import { extractFieldsFromInfo, hasRequestedField } from '../utils/extractFieldsFromInfo.js'

// 在 resolver 中使用
market: async (
  parent: TokenParent,
  args: MarketArgs,
  context: GraphQLContext,
  info: GraphQLResolveInfo  // ✅ 添加 info 参数
) => {
  // 检查是否请求了 price 字段
  if (hasRequestedField(info, ['price'])) {
    // 只加载 price 数据
    return await getMarketPrice(parent.chain, parent.address)
  }
  
  // 检查是否请求了多个字段
  const fields = extractFieldsFromInfo(info)
  const needsFullData = fields.some(f => 
    f.path.includes('volume24H') || 
    f.path.includes('marketCap')
  )
  
  if (needsFullData) {
    return await getFullMarketData(parent.chain, parent.address)
  }
  
  return null
}
```

## 在验证脚本中使用

验证脚本是静态分析工具，无法使用运行时的 `info` 参数。但是，我们可以：

1. **解析 GraphQL 文件**：当前实现（已实现）
2. **模拟 `info` 行为**：从解析的 AST 中提取字段（当前实现）

当前验证脚本已经通过解析 GraphQL 文件来提取字段，这类似于 `info` 的功能，但是是静态的。

## 在 Resolver 中使用 `info` 的示例

### 示例 1：字段选择优化

```typescript
import { GraphQLResolveInfo } from 'graphql'
import { hasRequestedField } from '../utils/extractFieldsFromInfo.js'

export const TokenResolvers = {
  Token: {
    project: async (
      parent: TokenParent,
      args: {},
      context: GraphQLContext,
      info: GraphQLResolveInfo
    ) => {
      // 检查是否请求了 logo 字段
      if (hasRequestedField(info, ['logo'])) {
        // 加载包含 logo 的完整项目数据
        return await getTokenProjectWithLogo(parent.chain, parent.address)
      }
      
      // 只加载基本项目数据
      return await getTokenProjectBasic(parent.chain, parent.address)
    }
  }
}
```

### 示例 2：数据源验证

```typescript
import { GraphQLResolveInfo } from 'graphql'
import { extractFieldsFromInfo } from '../utils/extractFieldsFromInfo.js'

export const QueryResolvers = {
  Query: {
    token: async (
      _: any,
      args: { chain: Chain; address: string },
      context: GraphQLContext,
      info: GraphQLResolveInfo
    ) => {
      // 获取请求的字段
      const requestedFields = extractFieldsFromInfo(info)
      
      // 从本地数据源加载数据
      const token = await getLocalToken(args.chain, args.address)
      
      // 验证数据源是否包含所有请求的字段
      const missingFields = requestedFields.filter(field => {
        const path = field.path.join('.')
        return !hasFieldPath(token, path.split('.'))
      })
      
      if (missingFields.length > 0) {
        logger.warn('Missing fields in local data source', {
          missingFields: missingFields.map(f => f.path.join('.'))
        })
      }
      
      return token
    }
  }
}
```

### 示例 3：性能优化

```typescript
import { GraphQLResolveInfo } from 'graphql'
import { hasAnyRequestedField } from '../utils/extractFieldsFromInfo.js'

export const TokenResolvers = {
  Token: {
    market: async (
      parent: TokenParent,
      args: { currency?: Currency },
      context: GraphQLContext,
      info: GraphQLResolveInfo
    ) => {
      // 检查是否请求了需要额外 API 调用的字段
      const needsExternalData = hasAnyRequestedField(info, [
        ['volume24H'],
        ['marketCap'],
        ['fullyDilutedValuation']
      ])
      
      if (needsExternalData) {
        // 调用外部 API 获取完整市场数据
        return await fetchMarketDataFromAPI(parent.chain, parent.address)
      }
      
      // 只从本地数据源获取基本价格数据
      return await getLocalMarketData(parent.chain, parent.address)
    }
  }
}
```

## 当前项目的使用建议

虽然当前项目通过缓存、批量查询、预取等机制实现了优化，但在以下场景中可以考虑使用 `info`：

1. **动态字段验证**：在 resolver 中验证数据源是否包含所有请求的字段
2. **条件数据加载**：根据请求的字段决定加载哪些数据
3. **权限控制**：根据请求的字段决定权限级别

## 验证脚本 vs Resolver

| 场景 | 验证脚本 | Resolver |
| **执行时机** | 构建时/开发时 | 运行时 |
| **数据来源** | GraphQL 文件 | 实际查询 |
| **使用方式** | 静态解析 AST | 使用 `info` 参数 |
| **目的** | 验证数据源结构 | 优化查询性能 |

两者互补：

- **验证脚本**：确保数据源包含所有可能的字段
- **Resolver + info**：在运行时根据实际查询优化性能
