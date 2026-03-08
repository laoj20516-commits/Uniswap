# GraphQL Resolver 参数在生产环境中的实际用法分析

## 概述

本文档基于 `USE_INFO_PARAMETER_EXAMPLE.md` 和实际生产代码，详细分析 GraphQL Resolver 的四个核心参数：`parent`、`args`、`context` 和 `info` 在生产环境中的实际用法。

## 参数类型定义

```typescript
type Resolver = (
  parent: ResolversParentTypes['TypeName'],
  args: ArgsType,
  context: ApolloServerContext,
  info?: GraphQLResolveInfo
) => Promise<ReturnType>
```

## 1. `parent` 参数

### 1.1 定义和作用

`parent` 是父级解析器返回的对象，包含当前字段的父级数据。

### 1.2 生产环境中的实际用法

#### Query 层级的 Resolver（`parent` 为 `Query` 类型）

```typescript
// server/src/graphql/resolvers/QueryResolver.ts
token: async (
  _: ResolversParentTypes['Query'],  // ✅ Query 层级的 parent 通常不使用，用 _ 表示
  args: QueryTokenArgs,
  context: ApolloServerContext,
  info?: GraphQLResolveInfo
): Promise<ResolversParentTypes['Token'] | null> => {
  // parent 在 Query 层级通常不使用
  const { chain, address } = args  // ✅ 从 args 获取参数
  // ...
}
```

**特点：**

- Query 层级的 `parent` 通常不使用，用 `_` 表示
- 所有数据都从 `args` 获取

#### Type 层级的 Resolver（`parent` 包含父级对象数据）

```typescript
// server/src/graphql/resolvers/TokenResolver.ts
Token: {
  market: async (
    parent: ResolversParentTypes['Token'],  // ✅ parent 包含 Token 对象的所有字段
    args: TokenMarketArgs
  ): Promise<Maybe<ResolversParentTypes['TokenMarket']>> => {
    // ✅ 从 parent 获取 token 信息
    const tokenId = parent.id || parent.address
    const chain = parent.chain
    
    // ✅ 使用 parent 的数据构建上下文
    const context = createErrorContext('Token.market', {
      tokenId,
      chain,
      currency: args.currency || CurrencyEnum.Usd,
    })
    
    // ✅ 使用 parent 的数据进行验证和查询
    if (!parent.chain || (!parent.address && !parent.id)) {
      logger.debug('TokenResolver.market: Missing required fields', context)
      return undefined
    }
    
    // ...
  }
}
```

**特点：**

- `parent` 包含父级对象的所有已解析字段
- 使用 `parent` 的数据进行验证、查询和日志记录
- `parent` 可能包含 `_localData` 等内部字段（用于传递额外信息）

#### 嵌套 Resolver（`parent` 包含嵌套数据）

```typescript
// server/src/graphql/resolvers/TokenResolver.ts
TokenProject: {
  tokens: async (
    parent: Maybe<ResolversParentTypes['TokenProject']> | null | undefined,
    args: { Token: Maybe<ResolversParentTypes['Token']> | null | undefined },
    context: ApolloServerContext,
    info?: GraphQLResolveInfo
  ): Promise<ResolversParentTypes['TokenProject']['tokens']> => {
    // ✅ 从 parent 获取 projectId
    const validatedTokenProjectObject = parent as unknown as ResolversParentTypes['TokenProject']
    const rawProjectId = validatedTokenProjectObject.id
    
    // ✅ 从 parent 获取 markets 数据（用于确定 currency）
    const currencyForCache = validatedTokenProjectObject.markets?.[0]?.currency || CurrencyEnum.Usd
    
    // ✅ 从 parent 获取 tokens 数组（用于推断 chain）
    const tokens = validatedTokenProjectObject.tokens.map((token) => ({
      chain: token.chain as Chain
    }))
    
    // ...
  }
}
```

**特点：**

- `parent` 包含父级对象的所有字段，包括嵌套字段
- 使用 `parent` 的数据进行缓存键生成、数据查询和验证
- `parent` 可能包含 `_localData` 等内部字段（用于传递上下文信息）

### 1.3 最佳实践

1. **Query 层级**：使用 `_` 表示不使用 `parent`
2. **Type 层级**：从 `parent` 获取必要的数据（如 `id`、`chain`、`address`）
3. **嵌套 Resolver**：使用 `parent` 的数据进行验证、查询和缓存键生成
4. **类型安全**：使用 `ResolversParentTypes` 确保类型安全
5. **空值处理**：始终检查 `parent` 是否为 `null` 或 `undefined`

## 2. `args` 参数

### 2.1 定义和作用

`args` 是 GraphQL 查询中传递给字段的参数。

### 2.2 生产环境中的实际用法

#### Query 层级的 Args

```typescript
// server/src/graphql/resolvers/QueryResolver.ts
token: async (
  _: ResolversParentTypes['Query'],
  args: QueryTokenArgs,  // ✅ 类型化的 args
  context: ApolloServerContext,
  info?: GraphQLResolveInfo
): Promise<ResolversParentTypes['Token'] | null> => {
  const { chain, address } = args  // ✅ 解构获取参数
  
  // ✅ 验证参数
  const validatedChain = AddressValidator.validateChainWithWarning(chain, 'token')
  
  // ✅ 使用参数构建缓存键
  const cacheKey = CacheKeys.token({ chain: validatedChain, address })
  
  // ...
}
```

**特点：**

- Args 是类型化的（使用 `QueryTokenArgs` 等类型）
- 从 `args` 解构获取参数
- 使用 `args` 进行验证、查询和缓存键生成

#### Type 层级的 Args

```typescript
// server/src/graphql/resolvers/TokenResolver.ts
Token: {
  market: async (
    parent: ResolversParentTypes['Token'],
    args: TokenMarketArgs  // ✅ 类型化的 args
  ): Promise<Maybe<ResolversParentTypes['TokenMarket']>> => {
    const { currency } = args  // ✅ 解构获取参数
    
    // ✅ 使用 args 的默认值
    const validatedCurrency = currency || CurrencyEnum.Usd
    
    // ✅ 使用 args 构建缓存键
    const cacheKey = CacheKeys.tokenMarket({
      chain: parent.chain,
      address: parent.address,
      currency: validatedCurrency,
    })
    
    // ...
  }
}
```

**特点：**

- Args 可能包含可选参数（如 `currency?: Currency`）
- 使用默认值处理可选参数
- Args 用于构建缓存键和查询参数

#### 嵌套 Resolver 的 Args

```typescript
// server/src/graphql/resolvers/TokenResolver.ts
TokenProject: {
  tokens: async (
    parent: Maybe<ResolversParentTypes['TokenProject']> | null | undefined,
    args: { Token: Maybe<ResolversParentTypes['Token']> | null | undefined },  // ✅ 自定义 args
    context: ApolloServerContext,
    info?: GraphQLResolveInfo
  ): Promise<ResolversParentTypes['TokenProject']['tokens']> => {
    const { Token } = args  // ✅ 解构获取参数
    
    // ✅ 使用 args 进行验证
    if (!Token) {
      logger.debug('TokenProject.tokens: No Token in args', { ...context })
      return []
    }
    
    // ...
  }
}
```

**特点：**

- Args 可能包含复杂对象（如 `Token` 对象）
- 使用 `args` 进行验证和查询
- Args 可能与 `parent` 数据结合使用

### 2.3 最佳实践

1. **类型安全**：使用类型化的 `args`（如 `QueryTokenArgs`、`TokenMarketArgs`）
2. **参数验证**：始终验证 `args` 的有效性
3. **默认值**：为可选参数提供默认值
4. **解构**：使用解构获取参数，提高代码可读性
5. **缓存键**：使用 `args` 构建缓存键，确保不同参数使用不同的缓存

## 3. `context` 参数

### 3.1 定义和作用

`context` 是 Apollo Server 上下文对象，包含请求级别的信息。

### 3.2 生产环境中的实际用法

#### Context 类型定义

```typescript
// server/src/graphql/server.ts
export interface ApolloServerContext {
  /** Chain identifier from request variables (defaults to 'ETHEREUM' if not provided) */
  chain: Chain
  /** Optional request ID for tracking and logging purposes */
  requestId?: string
}
```

#### 使用 Context 进行请求追踪

```typescript
// server/src/graphql/resolvers/QueryResolver.ts
token: async (
  _: ResolversParentTypes['Query'],
  args: QueryTokenArgs,
  context: ApolloServerContext,  // ✅ 类型化的 context
  info?: GraphQLResolveInfo
): Promise<ResolversParentTypes['Token'] | null> => {
  // ✅ 使用 context.requestId 进行请求追踪
  const requestContext = createErrorContext('token', { chain, address }, 
    context.requestId || `req_${getCurrentTimestamp()}`  // ✅ 使用 context.requestId，时间由 time-helpers 统一提供
  )
  
  // ✅ 在日志中使用 context.requestId
  logger.debug('token cache HIT', { 
    ...requestContext, 
    cacheKey,
    requestId: context.requestId  // ✅ 传递 requestId
  })
  
  // ...
}
```

**特点：**

- `context` 包含请求级别的信息（如 `requestId`）
- 使用 `context.requestId` 进行请求追踪和日志记录
- `context` 在整个请求生命周期中保持不变

#### 使用 Context 进行错误处理

```typescript
// server/src/graphql/resolvers/TokenResolver.ts
TokenProject: {
  tokens: async (
    parent: Maybe<ResolversParentTypes['TokenProject']> | null | undefined,
    args: { Token: Maybe<ResolversParentTypes['Token']> | null | undefined },
    context: ApolloServerContext,  // ✅ 类型化的 context
    info?: GraphQLResolveInfo
  ): Promise<ResolversParentTypes['TokenProject']['tokens']> => {
    // ✅ 使用 context.requestId 创建错误上下文
    const requestContext = createErrorContext('TokenProject.tokens', {
      projectId: validatedTokenProjectObject.id,
    }, context.requestId || `req_${getCurrentTimestamp()}` as string)
    
    // ✅ 在错误处理中使用 context
    return measurePerformance('TokenProject.tokens', async () => {
      try {
        // ...
      } catch (error) {
        logErrorWithContext('TokenProject.tokens', error, {
          ...requestContext,
          requestId: requestContext.requestId || `req_${getCurrentTimestamp()}` as string
        })
        return []
      }
    }, requestContext)
  }
}
```

**特点：**

- 使用 `context.requestId` 创建错误上下文
- 在错误处理中传递 `context` 信息
- `context` 用于日志记录和错误追踪

### 3.3 最佳实践

1. **类型安全**：使用类型化的 `context`（如 `ApolloServerContext`）
2. **请求追踪**：使用 `context.requestId` 进行请求追踪
3. **日志记录**：在日志中包含 `context.requestId`
4. **错误处理**：在错误处理中传递 `context` 信息
5. **上下文传递**：将 `context` 传递给辅助函数和工具函数

## 4. `info` 参数

### 4.1 定义和作用

`info` 是 `GraphQLResolveInfo` 对象，包含查询的元信息，可以用于字段选择优化。

### 4.2 生产环境中的实际用法

#### 使用 Info 进行字段选择优化

```typescript
// server/src/graphql/resolvers/QueryResolver.ts
token: async (
  _: ResolversParentTypes['Query'],
  args: QueryTokenArgs,
  context: ApolloServerContext,
  info?: GraphQLResolveInfo  // ✅ 可选的 info 参数
): Promise<ResolversParentTypes['Token'] | null> => {
  // ✅ 检查 info 是否存在
  if (!info) {
    throw new Error('GraphQLResolveInfo object is required')
  }
  
  // ✅ 使用 extractFieldsFromInfo 提取字段
  const fields = extractFieldsFromInfo(info)
  
  // ✅ 检查是否请求了特定字段（防止循环引用）
  if (fields.some(f => f.path.includes('token'))) {
    return null  // ✅ 防止循环引用
  }
  
  // ...
}
```

**特点：**

- `info` 是可选的（`info?: GraphQLResolveInfo`）
- 使用 `extractFieldsFromInfo` 提取字段信息
- 使用 `info` 防止循环引用和优化查询

#### 使用 Info 进行性能优化

```typescript
// server/src/graphql/resolvers/QueryResolver.ts
topTokens: async (
  _: ResolversParentTypes['Query'],
  args: QueryTopTokensArgs,
  context: ApolloServerContext,
  info?: GraphQLResolveInfo
): Promise<Array<ResolversParentTypes['Token'] | null>> => {
  if (!info) {
    throw new Error('GraphQLResolveInfo object is required')
  }
  
  // ✅ 提取字段信息
  const fields = extractFieldsFromInfo(info)
  
  // ✅ 检查是否请求了特定字段（防止循环引用）
  if (fields.some(f => f.path.includes('topTokens'))) {
    return []  // ✅ 防止循环引用
  }
  
  // ✅ 根据请求的字段决定加载哪些数据
  // 例如：如果只请求了 id 和 symbol，就不需要加载完整的数据
  const needsFullData = fields.some(f => 
    f.path.includes('market') || 
    f.path.includes('project')
  )
  
  if (needsFullData) {
    // 加载完整数据
  } else {
    // 只加载基本数据
  }
  
  // ...
}
```

**特点：**

- 使用 `info` 进行字段选择优化
- 根据请求的字段决定加载哪些数据
- 使用 `info` 防止循环引用

#### 使用 Info 进行数据源验证

```typescript
// server/src/graphql/resolvers/TokenResolver.ts
TokenProject: {
  tokens: async (
    parent: Maybe<ResolversParentTypes['TokenProject']> | null | undefined,
    args: { Token: Maybe<ResolversParentTypes['Token']> | null | undefined },
    context: ApolloServerContext,
    info?: GraphQLResolveInfo
  ): Promise<ResolversParentTypes['TokenProject']['tokens']> => {
    if (!info) {
      throw new Error('GraphQLResolveInfo object is required')
    }
    
    // ✅ 提取字段信息
    const fields = extractFieldsFromInfo(info)
    
    // ✅ 检查是否请求了特定字段（防止循环引用）
    if (fields.some(f => f.path.includes('tokens'))) {
      return []  // ✅ 防止循环引用
    }
    
    // ✅ 验证数据源是否包含所有请求的字段
    const requestedFields = fields.map(f => f.path.join('.'))
    // 验证逻辑...
    
    // ...
  }
}
```

**特点：**

- 使用 `info` 验证数据源是否包含所有请求的字段
- 使用 `info` 防止循环引用
- 使用 `info` 进行字段选择优化

### 4.3 最佳实践

1. **可选参数**：`info` 是可选的，始终检查是否存在
2. **字段提取**：使用 `extractFieldsFromInfo` 提取字段信息
3. **循环引用**：使用 `info` 防止循环引用
4. **性能优化**：根据请求的字段决定加载哪些数据
5. **数据源验证**：使用 `info` 验证数据源是否包含所有请求的字段

## 5. 综合示例

### 5.1 Query 层级的完整示例

```typescript
// server/src/graphql/resolvers/QueryResolver.ts
token: async (
  _: ResolversParentTypes['Query'],  // ✅ Query 层级的 parent 不使用
  args: QueryTokenArgs,  // ✅ 类型化的 args
  context: ApolloServerContext,  // ✅ 类型化的 context
  info?: GraphQLResolveInfo  // ✅ 可选的 info
): Promise<ResolversParentTypes['Token'] | null> => {
  // ✅ 1. 检查 info 是否存在
  if (!info) {
    throw new Error('GraphQLResolveInfo object is required')
  }
  
  // ✅ 2. 提取字段信息
  const fields = extractFieldsFromInfo(info)
  
  // ✅ 3. 防止循环引用
  if (fields.some(f => f.path.includes('token'))) {
    return null
  }
  
  // ✅ 4. 从 args 获取参数
  const { chain, address } = args
  
  // ✅ 5. 使用 context.requestId 创建错误上下文
  const requestContext = createErrorContext('token', { chain, address }, 
    context.requestId || `req_${getCurrentTimestamp()}`
  )
  
  // ✅ 6. 使用 measurePerformance 包装操作
  return measurePerformance('token', async () => {
    try {
      // ✅ 7. 验证参数
      const validatedChain = AddressValidator.validateChainWithWarning(chain, 'token')
      
      // ✅ 8. 构建缓存键
      const cacheKey = CacheKeys.token({ chain: validatedChain, address })
      
      // ✅ 9. 检查缓存
      if (hasCached(cacheKey)) {
        const cachedToken = getCached<ResolversParentTypes['Token'] | null>(cacheKey)
        if (cachedToken !== null && cachedToken !== undefined) {
          logger.debug('token cache HIT', { ...requestContext, cacheKey })
          return cachedToken
        }
      }
      
      // ✅ 10. 查询数据
      // ...
      
      return token
    } catch (error) {
      // ✅ 11. 错误处理
      if (error instanceof AddressValidator.ValidationError) {
        logErrorWithContext('token', error, requestContext)
        return null
      }
      throw error
    }
  }, requestContext)
}
```

### 5.2 Type 层级的完整示例

```typescript
// server/src/graphql/resolvers/TokenResolver.ts
Token: {
  market: async (
    parent: ResolversParentTypes['Token'],  // ✅ parent 包含 Token 对象的所有字段
    args: TokenMarketArgs  // ✅ 类型化的 args
  ): Promise<Maybe<ResolversParentTypes['TokenMarket']>> => {
    // ✅ 1. 从 parent 获取数据
    const tokenId = parent.id || parent.address
    const chain = parent.chain
    
    // ✅ 2. 从 args 获取参数
    const { currency } = args
    const validatedCurrency = currency || CurrencyEnum.Usd
    
    // ✅ 3. 创建错误上下文（不使用 context，因为没有传递）
    const context = createErrorContext('Token.market', {
      tokenId,
      chain,
      currency: validatedCurrency,
    })
    
    // ✅ 4. 使用 measurePerformance 包装操作
    return measurePerformance('Token.market', async () => {
      try {
        // ✅ 5. 验证 parent 数据
        if (!parent.chain || (!parent.address && !parent.id)) {
          logger.debug('TokenResolver.market: Missing required fields', context)
          return undefined
        }
        
        // ✅ 6. 构建缓存键（使用 parent 和 args）
        const cacheKey = CacheKeys.tokenMarket({
          chain: parent.chain,
          address: parent.address,
          currency: validatedCurrency,
        })
        
        // ✅ 7. 检查缓存
        const cached = getCached<ResolversParentTypes['TokenMarket']>(cacheKey)
        if (cached) {
          logger.debug('TokenResolver.market: Cache HIT', { ...context, cacheKey })
          return cached
        }
        
        // ✅ 8. 查询数据
        // ...
        
        return marketData
      } catch (error) {
        // ✅ 9. 错误处理
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext('Token.market', error, context)
          return undefined
        }
        logErrorWithContext('Token.market', error, context)
        return undefined
      }
    }, context)
  }
}
```

### 5.3 嵌套 Resolver 的完整示例

```typescript
// server/src/graphql/resolvers/TokenResolver.ts
TokenProject: {
  tokens: async (
    parent: Maybe<ResolversParentTypes['TokenProject']> | null | undefined,  // ✅ parent 包含 TokenProject 对象
    args: { Token: Maybe<ResolversParentTypes['Token']> | null | undefined },  // ✅ 自定义 args
    context: ApolloServerContext,  // ✅ 类型化的 context
    info?: GraphQLResolveInfo  // ✅ 可选的 info
  ): Promise<ResolversParentTypes['TokenProject']['tokens']> => {
    // ✅ 1. 检查 info 是否存在
    if (!info) {
      throw new Error('GraphQLResolveInfo object is required')
    }
    
    // ✅ 2. 提取字段信息
    const fields = extractFieldsFromInfo(info)
    
    // ✅ 3. 防止循环引用
    if (fields.some(f => f.path.includes('tokens'))) {
      return []
    }
    
    // ✅ 4. 从 args 获取参数
    const { Token } = args
    
    // ✅ 5. 从 parent 获取数据
    const validatedTokenProjectObject = parent as unknown as ResolversParentTypes['TokenProject']
    const rawProjectId = validatedTokenProjectObject.id
    const currencyForCache = validatedTokenProjectObject.markets?.[0]?.currency || CurrencyEnum.Usd
    
    // ✅ 6. 使用 context.requestId 创建错误上下文
    const requestContext = createErrorContext('TokenProject.tokens', {
      projectId: validatedTokenProjectObject.id,
    }, context.requestId || `req_${getCurrentTimestamp()}` as string)
    
    // ✅ 7. 使用 measurePerformance 包装操作
    return measurePerformance<ResolversParentTypes['TokenProject']['tokens']>('TokenProject.tokens', async () => {
      try {
        // ✅ 8. 构建缓存键（使用 parent 和 args）
        const cacheKey = CacheKeys.tokenProjectTokens({
          projectId: rawProjectId,
          currency: currencyForCache,
        })
        
        // ✅ 9. 检查缓存
        const cached = getCached<ResolversParentTypes['TokenProject']['tokens']>(cacheKey)
        if (cached && cached.length > 0) {
          logger.debug('TokenProject.tokens cache HIT', { ...requestContext, cacheKey, count: cached.length })
          return cached
        }
        
        // ✅ 10. 查询数据
        // ...
        
        return tokens
      } catch (error) {
        // ✅ 11. 错误处理
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext('TokenProject.tokens', error, requestContext)
          return []
        }
        logErrorWithContext('TokenProject.tokens', error, requestContext)
        return []
      }
    }, requestContext)
  }
}
```

## 6. 总结

### 6.1 参数使用总结

| 参数 | Query 层级 | Type 层级 | 嵌套 Resolver |
| `parent` | 不使用（用 `_`） | 包含父级对象的所有字段 | 包含父级对象的所有字段（包括嵌套字段） |
| `args` | 类型化的查询参数 | 类型化的字段参数 | 自定义参数（可能包含复杂对象） |
| `context` | 包含 `requestId` 等请求信息 | 可能不传递（使用局部 `context`） | 包含 `requestId` 等请求信息 |
| `info` | 用于字段选择和循环引用检查 | 通常不使用 | 用于字段选择和循环引用检查 |

### 6.2 最佳实践总结

1. **类型安全**：始终使用类型化的参数（`ResolversParentTypes`、`QueryTokenArgs`、`ApolloServerContext`）
2. **参数验证**：始终验证 `args` 和 `parent` 的有效性
3. **请求追踪**：使用 `context.requestId` 进行请求追踪和日志记录
4. **字段选择**：使用 `info` 进行字段选择优化和循环引用检查
5. **错误处理**：在错误处理中传递上下文信息（`requestContext`）
6. **性能优化**：使用 `measurePerformance` 包装操作，使用缓存减少查询
7. **代码一致性**：遵循统一的代码模式（`createErrorContext`、`measurePerformance`、`logErrorWithContext`）

### 6.3 常见错误和注意事项

1. **不要忽略 `parent`**：在 Type 层级和嵌套 Resolver 中，`parent` 包含重要的数据
2. **不要忽略 `info`**：使用 `info` 进行字段选择优化和循环引用检查
3. **不要忽略 `context`**：使用 `context.requestId` 进行请求追踪
4. **不要忽略类型**：始终使用类型化的参数，确保类型安全
5. **不要忽略错误处理**：始终进行错误处理，使用 `logErrorWithContext` 记录错误

## 7. 参考

- [USE_INFO_PARAMETER_EXAMPLE.md](./USE_INFO_PARAMETER_EXAMPLE.md) - `info` 参数使用示例
- [QueryResolver.ts](./QueryResolver.ts) - Query 层级 Resolver 实现
- [TokenResolver.ts](./TokenResolver.ts) - Type 层级 Resolver 实现
- [server.ts](../server.ts) - Apollo Server 上下文定义
