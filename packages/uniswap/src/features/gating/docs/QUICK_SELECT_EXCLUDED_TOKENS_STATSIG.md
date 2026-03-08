# Statsig Dynamic Config: quick_select_excluded_tokens

## 位置 / Location

**Statsig Console** → **Dynamic Configs** → **New Config**

- **Config Name**（配置名称）: `quick_select_excluded_tokens`
- **分类**: Shared（与 Web、Wallet 共用）

## 结构 / Structure

### Config Key

- **`excludedTokens`** (`Array<{ chainId: number, address: string }>`) - Tokens to exclude from Token Selector quick-select (common tokens)

### QuickSelectExcludedTokenItem

```typescript
{
  chainId: number   // UniverseChainId, e.g. 1995 = Unichain
  address: string   // Token contract address (lowercase preferred)
}
```

## 示例值 / Example Value

```json
{
  "excludedTokens": [
    {
      "chainId": 1995,
      "address": "0x588ce4f028d8e7b53b687865d6a67b3a54c75518"
    }
  ]
}
```

### 默认值说明

- **chainId 1995** = Unichain
- **0x588ce4f028d8e7b53b687865d6a67b3a54c75518** = USDT on Unichain（上线时流动性不足，WEB-6284）

## 创建步骤 / Creation Steps

1. 登录 [Statsig Console](https://console.statsig.com)
2. 选择对应 Project（如 Uniswap）
3. 进入 **Dynamic Configs** 标签
4. 点击 **Create Dynamic Config**
5. **Config Name** 填写: `quick_select_excluded_tokens`
6. **Default value** 使用上述 JSON 示例
7. 保存并发布

## 用途 / Usage

该配置用于控制 Token Selector「常用代币」中需要排除的代币，例如：

- 流动性不足的 token
- 需要临时隐藏的 token

代码中通过 `useQuickSelectExcludedTokens` hook 读取，未配置时使用默认值。
