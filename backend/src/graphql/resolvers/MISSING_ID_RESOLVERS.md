# ID Resolver 实现状态报告

## 概述

本报告列出了在 GraphQL schema 中定义了 `id: ID!` 字段的类型的 resolver 实现状态。

## 检查方法

1. 查找 schema 中所有有 `id: ID!` 的类型
2. 检查对应的 resolver 文件是否实现了 `id` resolver
3. 检查 resolver index.ts 中是否注册了该类型

## 已实现 ID Resolver 的类型 ✅

以下类型已经在 resolver 中实现了 `id` 字段：

### Pool 相关类型

1. **V3PoolTick** - ✅ `PoolTickResolver.ts`
   - Resolver: `PoolTickResolvers.V3PoolTick.id`
   - ID 格式: `v3Tick:{poolId}:{tickIdx}` 或使用现有的 id

2. **V4PoolTick** - ✅ `PoolTickResolver.ts`
   - Resolver: `PoolTickResolvers.V4PoolTick.id`
   - ID 格式: `v4Tick:{poolId}:{tickIdx}` 或使用现有的 id

3. **PoolTransaction** - ✅ `PoolTransactionResolver.ts`
   - Resolver: `PoolTransactionResolvers.PoolTransaction.id`
   - ID 格式: `poolTx:{chain}:{hash}:{protocolVersion}` 或使用现有的 id

4. **TimestampedPoolPrice** - ✅ `TimestampedPoolPriceResolver.ts`
   - Resolver: `TimestampedPoolPriceResolvers.TimestampedPoolPrice.id`
   - ID 格式: `poolPrice:{poolId}:{timestamp}` 或使用现有的 id

### Token 相关类型

5. **Amount** - ✅ `TokenResolver.ts`
6. **Token** - ✅ `TokenResolver.ts`
7. **TokenAmount** - ✅ `MiscTypesResolver.ts`
   - Resolver: `MiscTypesResolvers.TokenAmount.id`
8. **TokenMarket** - ✅ `TokenResolver.ts`
9. **TokenProject** - ✅ `TokenResolver.ts`
10. **TokenProjectMarket** - ✅ `PortfolioResolver.ts`
11. **TimestampedAmount** - ✅ `TokenResolver.ts`
12. **TimestampedOhlc** - ✅ `TokenResolver.ts`
13. **PriceHighLow** - ✅ `TokenResolver.ts`

### Pool 类型

14. **V2Pair** - ✅ `V2PairResolver.ts`
15. **V3Pool** - ✅ `V3PoolResolver.ts`
16. **V4Pool** - ✅ `V4PoolResolver.ts`
17. **V4PoolHook** - ✅ `V4PoolResolver.ts`
18. **RewardsCampaign** - ✅ `V4PoolResolver.ts`

### Quote 相关类型

19. **QuotePoolInfo** - ✅ `QuoteResolver.ts`
20. **QuoteTokenInfo** - ✅ `QuoteResolver.ts`
21. **QuoteV2PairInfo** - ✅ `QuoteResolver.ts`

### Common 类型

1. **Image** - ✅ `ImageResolver.ts`
   - Resolver: `ImageResolvers.Image.id`
2. **Dimensions** - ✅ `DimensionsResolver.ts`
   - Resolver: `DimensionsResolvers.Dimensions.id`
3. **IPool** - ✅ `IPoolResolver.ts`
   - Resolver: `IPoolResolvers.IPool.__resolveType` (union type)

### Amount 相关类型

1. **AmountChange** - ✅ `AmountChangeResolver.ts`
   - Resolver: `AmountChangeResolvers.AmountChange.id`
   - ID 格式: `amountChange:{currency}:{timestamp}` 或使用现有的 id

### Asset Activity 相关类型

1. **AssetActivity** - ✅ `AssetActivityResolver.ts`
   - Resolver: `AssetActivityResolvers.AssetActivity.id`
   - ID 格式: `assetActivity:{chain}:{hash}:{timestamp}` 或使用现有的 id

### Transaction 相关类型

1. **Transaction** - ✅ `TransactionTypesResolver.ts`
   - Resolver: `TransactionTypesResolvers.Transaction.id`
   - ID 格式: `tx:{hash}` 或 `tx:{from}:{to}:{nonce}` 或使用现有的 id

2. **TransactionNotification** - ✅ `TransactionTypesResolver.ts`
   - Resolver: `TransactionTypesResolvers.TransactionNotification.id`
   - ID 格式: `txNotification:{hash}:{timestamp}` 或使用现有的 id

3. **TransactionDetails** - ✅ `ActivityDetailsTypesResolver.ts`
   - Resolver: `ActivityDetailsTypesResolvers.TransactionDetails.id`
   - ID 格式: `txDetails:{hash}` 或 `txDetails:{from}:{to}:{nonce}` 或使用现有的 id

4. **SwapOrderDetails** - ✅ `ActivityDetailsTypesResolver.ts`
   - Resolver: `ActivityDetailsTypesResolvers.SwapOrderDetails.id`
   - ID 格式: `swapOrder:{hash}` 或 `swapOrder:{offerer}:{hash}` 或使用现有的 id

5. **OnRampTransactionDetails** - ✅ `ActivityDetailsTypesResolver.ts`
   - Resolver: `ActivityDetailsTypesResolvers.OnRampTransactionDetails.id`
   - ID 格式: `onRampTx:{receiverAddress}:{transactionReferenceId}` 或使用现有的 id

6. **OffRampTransactionDetails** - ✅ `ActivityDetailsTypesResolver.ts`
   - Resolver: `ActivityDetailsTypesResolvers.OffRampTransactionDetails.id`
   - ID 格式: `offRampTx:{senderAddress}:{transactionReferenceId}` 或使用现有的 id

### Application 相关类型

1. **ApplicationContract** - ✅ `MiscTypesResolver.ts`
   - Resolver: `MiscTypesResolvers.ApplicationContract.id`
2. **DescriptionTranslations** - ✅ `MiscTypesResolver.ts`
   - Resolver: `MiscTypesResolvers.DescriptionTranslations.id`
3. **PushNotification** - ✅ `MiscTypesResolver.ts`
   - Resolver: `MiscTypesResolvers.PushNotification.id`

### Portfolio 相关类型

1. **Portfolio** - ✅ `PortfolioResolver.ts`
2. **TokenBalance** - ✅ `PortfolioResolver.ts`

### NFT 相关类型

1. **NftActivity** - ✅ `NftActivityResolver.ts`
   - Resolver: `NftActivityResolvers.NftActivity.id`
   - ID 格式: `nftActivity:{address}:{tokenId}:{transactionHash}:{timestamp}` 或使用现有的 id

2. **NftAsset** - ✅ `NftAssetResolver.ts`
   - Resolver: `NftAssetResolvers.NftAsset.id`
   - ID 格式: `nftAsset:{chain}:{address}:{tokenId}` 或使用现有的 id

3. **NftAssetRarity** - ✅ `NftAssetRarityResolver.ts`
   - Resolver: `NftAssetRarityResolvers.NftAssetRarity.id`
   - ID 格式: `nftAssetRarity:{assetId}:{provider}` 或使用现有的 id

4. **NftAssetTrait** - ✅ `NftAssetTraitResolver.ts`

- Resolver: `NftAssetTraitResolvers.NftAssetTrait.id`
  - ID 格式: `nftAssetTrait:{assetId}:{name}:{value}` 或使用现有的 id

1. **NftBalance** - ✅ `NftBalanceResolver.ts`
   - Resolver: `NftBalanceResolvers.NftBalance.id`
   - ID 格式: `nftBalance:{ownerAddress}:{address}:{assetId}` 或使用现有的 id

2. **NftCollectionBalance** - ✅ `NftCollectionBalanceResolver.ts`
   - Resolver: `NftCollectionBalanceResolvers.NftCollectionBalance.id`
   - ID 格式: `nftCollectionBalance:{address}:{name}` 或使用现有的 id

3. **NftCollectionMarketplace** - ✅ `NftCollectionMarketplaceResolver.ts`

- Resolver: `NftCollectionMarketplaceResolvers.NftCollectionMarketplace.id`
  - ID 格式: `nftCollectionMarketplace:{collectionId}:{marketplace}` 或使用现有的 id

45. **NftCollectionTrait** - ✅ `NftCollectionTraitResolver.ts`
   - Resolver: `NftCollectionTraitResolvers.NftCollectionTrait.id`
   - ID 格式: `nftCollectionTrait:{collectionId}:{name}` 或使用现有的 id

46. **NftCollectionTraitStats** - ✅ `NftCollectionTraitStatsResolver.ts`
   - Resolver: `NftCollectionTraitStatsResolvers.NftCollectionTraitStats.id`
   - ID 格式: `nftCollectionTraitStats:{collectionId}:{name}:{value}` 或使用现有的 id

47. **NftFee** - ✅ `NftFeeResolver.ts`
   - Resolver: `NftFeeResolvers.NftFee.id`
   - ID 格式: `nftFee:{payoutAddress}:{basisPoints}` 或使用现有的 id

48. **NftProfile** - ✅ `NftProfileResolver.ts`
   - Resolver: `NftProfileResolvers.NftProfile.id`
   - ID 格式: `nftProfile:{address}:{username}` 或使用现有的 id

49. **NftRouteResponse** - ✅ `NftRouteResponseResolver.ts`
   - Resolver: `NftRouteResponseResolvers.NftRouteResponse.id`
   - ID 格式: `nftRouteResponse:{toAddress}:{timestamp}` 或使用现有的 id

50. **NftTrade** - ✅ `NftTradeResolver.ts`
   - Resolver: `NftTradeResolvers.NftTrade.id`
   - ID 格式: `nftTrade:{contractAddress}:{tokenId}:{marketplace}` 或使用现有的 id

### Ramp 相关类型

51. **OffRampServiceProvider** - ✅ `RampTypesResolver.ts`
   - Resolver: `RampTypesResolvers.OffRampServiceProvider.id`
52. **OnRampServiceProvider** - ✅ `RampTypesResolver.ts`
   - Resolver: `RampTypesResolvers.OnRampServiceProvider.id`

### AssetChange Union 成员类型

52. **TokenTransfer** - ✅ `AssetChangeTypesResolver.ts`
    - Resolver: `AssetChangeTypesResolvers.TokenTransfer.id`
    - ID 格式: `tokenTransfer:{sender}:{recipient}:{assetId}:{quantity}` 或使用现有的 id

53. **NftTransfer** - ✅ `AssetChangeTypesResolver.ts`
    - Resolver: `AssetChangeTypesResolvers.NftTransfer.id`
    - ID 格式: `nftTransfer:{sender}:{recipient}:{assetId}` 或使用现有的 id

54. **OnRampTransfer** - ✅ `AssetChangeTypesResolver.ts`
    - Resolver: `AssetChangeTypesResolvers.OnRampTransfer.id`
    - ID 格式: `onRampTransfer:{transactionReferenceId}` 或使用现有的 id

55. **TokenApproval** - ✅ `AssetChangeTypesResolver.ts`
    - Resolver: `AssetChangeTypesResolvers.TokenApproval.id`
    - ID 格式: `tokenApproval:{assetId}:{approvedAddress}:{quantity}` 或使用现有的 id

56. **NftApproval** - ✅ `AssetChangeTypesResolver.ts`
    - Resolver: `AssetChangeTypesResolvers.NftApproval.id`
    - ID 格式: `nftApproval:{assetId}:{approvedAddress}` 或使用现有的 id

57. **NftApproveForAll** - ✅ `AssetChangeTypesResolver.ts`
    - Resolver: `AssetChangeTypesResolvers.NftApproveForAll.id`
    - ID 格式: `nftApproveForAll:{assetId}:{operatorAddress}` 或使用现有的 id

58. **OffRampTransfer** - ✅ `AssetChangeTypesResolver.ts`
    - Resolver: `AssetChangeTypesResolvers.OffRampTransfer.id`
    - ID 格式: `offRampTransfer:{transactionReferenceId}` 或使用现有的 id

**注意**: 这些类型是 `AssetChange` union 的成员，前端代码中确实查询了它们的 `id` 字段，因此已为它们添加了单独的 id resolver。

### ActivityDetails Union

- 所有成员类型（`TransactionDetails`, `SwapOrderDetails`, `OnRampTransactionDetails`, `OffRampTransactionDetails`）都已实现 id resolver ✅

## 文件组织

所有 resolver 文件都按照类型名称命名，遵循以下模式：

- `{TypeName}Resolver.ts` - 单个类型的 resolver
- `{TypeName}TypesResolver.ts` - 多个相关类型的 resolver（如 `ActivityDetailsTypesResolver.ts`）

## 总结

- **已实现**: 58 个类型的 id resolver
- **Union 成员**: 所有 `AssetChange` union 成员类型都已实现 id resolver（7 个）
- **文件组织**: 所有文件都按照类型名称命名，便于维护和查找

## 参考实现

可以参考以下文件的实现方式：

- `QuoteResolver.ts` - 展示了如何为简单类型实现 id resolver
- `TokenResolver.ts` - 展示了如何为复杂类型实现 id resolver
- `V3PoolResolver.ts` - 展示了如何为 pool 类型实现 id resolver
- `PoolTransactionResolver.ts` - 展示了如何为交易类型实现 id resolver
- `ActivityDetailsTypesResolver.ts` - 展示了如何为多个相关类型实现 id resolver
