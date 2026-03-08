# 本地交易数据转换脚本

## 概述

`convertLocalTransactions.ts` 脚本用于将 `localTransactions.json` 从 `tokenIn`/`tokenOut` 格式转换为 `token0`/`token1` 格式，以匹配 GraphQL schema。

## 转换规则

### 字段映射

1. **代币字段**：
   - `tokenIn`/`tokenOut` → `token0`/`token1`（按地址排序）
   - 地址较小的代币为 `token0`，地址较大的代币为 `token1`

2. **数量字段**：
   - `amountIn`/`amountOut` → `token0Quantity`/`token1Quantity`
   - 符号规则：
     - **负数**：代币离开池子（被卖出/交换出）
     - **正数**：代币进入池子（被买入/交换入）
   - 对于 SWAP：
     - `tokenIn` 的数量为负数（离开池子）
     - `tokenOut` 的数量为正数（进入池子）

3. **账户字段**：
   - `from` → `account`

4. **USD 价值字段**：
   - `amountInUSD`/`amountOutUSD` → `usdValue`
   - 取两者中的较大值

## 使用方法

### 1. 运行转换脚本

```bash
# 使用 tsx 运行
npx tsx server/src/scripts/convertLocalTransactions.ts

# 或使用 ts-node
npx ts-node server/src/scripts/convertLocalTransactions.ts
```

### 2. 检查输出

脚本会生成以下文件：

- **`localTransactions.converted.json`**：转换后的数据
- **`localTransactions.backup.json`**：原始数据的备份

### 3. 验证转换结果

检查转换后的文件，确保：

- 所有交易都有 `token0` 和 `token1` 字段
- `token0` 的地址 < `token1` 的地址（按字母顺序）
- 数量字段的符号正确（tokenIn 为负，tokenOut 为正）
- `account` 字段已正确映射

### 4. 应用转换

如果转换结果正确，可以替换原文件：

```bash
# 方法 1：直接替换（推荐先备份）
cp server/src/web/localTransactions.converted.json server/src/web/localTransactions.json

# 方法 2：手动合并（更安全）
# 使用 diff 工具比较两个文件，然后手动合并
```

## 转换示例

### 原始格式

```json
{
  "id": "0x123...",
  "hash": "0x123...",
  "chain": "ETHEREUM",
  "type": "SWAP",
  "from": "0xabc...",
  "tokenIn": {
    "address": "DEFAULT_NATIVE_ADDRESS",
    "symbol": "ETH"
  },
  "tokenOut": {
    "address": "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599",
    "symbol": "WBTC"
  },
  "amountIn": "3.18",
  "amountOut": "12.88",
  "amountInUSD": { "value": 3180 },
  "amountOutUSD": { "value": 128 }
}
```

### 转换后格式

```json
{
  "id": "0x123...",
  "hash": "0x123...",
  "chain": "ETHEREUM",
  "type": "SWAP",
  "account": "0xabc...",
  "token0": {
    "address": "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599",
    "symbol": "WBTC"
  },
  "token1": {
    "address": "DEFAULT_NATIVE_ADDRESS",
    "symbol": "ETH"
  },
  "token0Quantity": "12.88",
  "token1Quantity": "-3.18",
  "usdValue": {
    "value": 3180,
    "currency": "USD"
  }
}
```

**说明**：

- `token0` 是 WBTC（地址 `0x2260...` < `DEFAULT_NATIVE_ADDRESS`）
- `token1` 是 ETH
- `token0Quantity` 为正（WBTC 进入池子）
- `token1Quantity` 为负（ETH 离开池子）

## 注意事项

1. **备份**：脚本会自动创建备份，但建议在运行前手动备份原文件
2. **验证**：转换后务必验证数据完整性
3. **测试**：在应用转换前，先在测试环境验证清理函数是否能正确处理新格式
4. **回滚**：如有问题，可以使用备份文件恢复

## 故障排除

### 问题：某些交易被跳过

**原因**：交易缺少 `tokenIn` 或 `tokenOut` 字段

**解决**：检查原始数据，确保所有交易都有完整的代币信息

### 问题：数量符号不正确

**原因**：可能是 ADD/REMOVE 类型的交易需要不同的符号规则

**解决**：检查 `type` 字段，对于非 SWAP 类型，可能需要调整符号逻辑

## 相关文件

- `server/src/graphql/utils/cleanup.ts`：清理函数（已支持两种格式）
- `server/src/web/localTransactions.json`：原始数据文件
- `server/src/graphql/schema.ts`：GraphQL schema 定义
