# Pool 解析与 "Pool data missing required address field" 根因说明

本文说明「Pool data missing required address field」（含 WORLDCHAIN）出现的原因，以及数据源与「按 schema/请求统一解析」的关系。

---

## 1. 为什么会出现这些问题？

可能来自两方面，且常同时存在：

### 1.1 数据源问题（Data source）

- **约定**：`LocalPoolDataSource` 规定 V2/V3 池子必须有 **42 字符地址**（`0x` + 40 位 hex），字段为 `id` 或 `address`；V4 使用 `poolId`（64 字符）。
- **现状**：若某链（例如 WORLDCHAIN）在 unifiedDataSource / 本地 JSON 中，把 V2/V3 的 `id` 或 `address` 存成了 **0x+64（bytes32）**、截断或其它格式，则不符合上述约定。
- **结果**：`cleanPoolData` 里对 V2/V3 的 `AddressValidator.sanitizePool` / `sanitize` 只接受 42 字符，会得到 `poolAddress === null`，于是打 warn 并返回 `null`，该条被过滤掉。

**结论**：若日志里大量出现 "Pool data missing required address field" 且带有 `chain: WORLDCHAIN` 等，首先应检查该链的 **数据源** 是否对 V2/V3 提供了正确的 42 字符 `address`（或 `id`）；若数据源只有 poolId/bytes32，需要在数据层或 ingest 时做「poolId → 20 字节 address」的映射或链特定规范化。

### 1.2 获取数据的方法未按「父对象 + schema + 请求」统一实现

- **当前流程**：  
  - 通过 `getLocalPoolsByChainId(chain)` 按链拉取全量 pool；  
  - 再按协议版本过滤（V2/V3/V4）；  
  - 对每条调用 `cleanPoolData(pool, chain)`，返回 `null` 的从结果中排除（如 `cleanArray(..., cleanPoolData)`）。  
- **缺失**：  
  - 没有用 **extractFieldsFromInfo** 得到「当前请求的字段与参数」；  
  - 没有用 **resolveFieldCache** 那套「父类型 + 字段名 + 参数 → 缓存键」来统一决定「这条解析从哪里取数、返回什么形状」；  
  - 也没有显式按 **schema 中该字段的返回类型**（如 `topV2Pairs` → `[V2Pair!]`，`V2Pair.address: String!`）做「只返回符合 schema 的条目」的统一校验。

因此，从「从父对象当中统一实现、通过 extractFieldsFromInfo / resolveFieldCache 获取与 schema 实际类型和查询参数匹配的数据」的角度看，**当前确实没有完全实现**：  
- 数据是按「链 + 协议版本」拉取并清理的，而不是按「当前解析的字段 + args + 返回类型」来约束数据形状与来源。  
- 结果是：不符合 schema 的条（如缺合法 address）会在 `cleanPoolData` 被丢弃并打 warn，但**没有**在「解析层」统一用 info/args 声明「只返回与 schema 和查询参数匹配的数据」。

---

## 2. 与现有工具的关系

| 工具 / 文件 | 作用 |
|-------------|------|
| **extractFieldsFromInfo**（extractFieldsFromInfo.ts） | 从 `info` 提取请求的字段路径、别名、参数，可用于「按请求字段/参数决定取哪些数据、做哪些校验」。 |
| **resolveFieldCache**（resolveFieldCache.ts） | 根据 `info.parentType`、`info.fieldName` 和参数，用 `CacheKeys.query(...)` 等生成缓存键，实现「按字段+参数」读缓存；与 schema / graphql.queries 一致。 |
| **schema.ts** | 定义 `V2Pair.address: String!`、`topV2Pairs(chain, first, ...): [V2Pair!]` 等；「与 schema 匹配的数据」即满足这些类型与必填字段的数据。 |

若要「从父对象统一实现、按 schema 和查询参数取数」：  
- 在解析 `topV2Pairs` / `topV3Pools` 等时，应使用与 **resolveFieldCache** 相同的参数来源（如 `extractFieldArguments(info)` 得到 `chain, first, ...`）和 **CacheKeys.query** 的键；  
- 返回前应只保留 **cleanPoolData 非 null** 的条目（即已满足当前 schema 对 address/poolId 的校验），这样返回列表在类型上就与 schema 一致。

---

## 3. 建议的修复方向

1. **数据源（优先）**  
   - 检查 WORLDCHAIN（及所有出现 warn 的链）的 V2/V3 池在 unifiedDataSource 中的 `id` / `address` 格式。  
   - 若为 0x+64 或其它格式，应在数据源或 ingest 中统一为 **42 字符 address**，或提供 poolId → address 的映射，再写入 `address` 字段。  
   - **已实现**：`UnifiedDataSourceStructure.poolIdToAddress`（可选）与 `localDataService.getPoolIdToAddressMap(chainId)`；`cleanup.cleanPoolData` 在 V2/V3 的 Priority 5 会从该映射解析 42 字符 address。  
   - 这样从根源上减少「缺 address」的条，从而减少 warn。

2. **解析层统一（已实现）**  
   - 在 `topV2Pairs` / `topV3Pools` / `topV4Pools` 列表解析中，**显式**用 `extractFieldArguments(info, 'topV2Pairs'|'topV3Pools'|'topV4Pools')` 取 args，与 **resolveFieldCache** 相同的 `CacheKeys.query({ field: '...', chain, first, tvlCursor, tokenFilter })` 读/写缓存。  
   - 列表结果只包含 `cleanPoolData(pool, chain) !== null`（或 V4 经 convertLocalPoolToV4Pool 合规）的项，保证返回的每条都符合 schema 的 `V2Pair` / `V3Pool` / `V4Pool`（含 `address: String!` 或 `poolId`）。  
   - 实现位置：`QueryResolver.ts` 中 `topV2Pairs`、`topV3Pools`、`topV4Pools`；参数来源统一为 info，缓存键与 `getResolvedFieldCacheKey` 一致。

3. **日志**  
   - 不改变「缺 address 时返回 null」的语义；若需减少噪音，可对「列表场景下被过滤掉的条数」打 **debug**，而不对每条缺 address 的 pool 打 warn（或仅在非列表、单条解析时打 warn）。是否降级日志可按运维需求再定。

---

## 4. 小结

- **问题来源**：既有 **数据源**（某链 V2/V3 的 id/address 格式不符合 42 字符约定），也有 **获取数据方法**（未通过 extractFieldsFromInfo / resolveFieldCache 与 schema、查询参数统一，未在解析层显式「只返回符合类型与参数的数据」）。  
- **修复**：先保证数据源中 V2/V3 的 address 正确；再可选地在列表解析中按「字段 + args + schema」统一取数与过滤，使返回数据与 schema 和查询参数一致。
