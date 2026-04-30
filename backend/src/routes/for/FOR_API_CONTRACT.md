# FOR API 契约规范（Gateway 侧必须遵守）

本文件为 **Fiat On-Ramp / Off-Ramp API** 的响应契约，供 **Gateway**（`for.interface.gateway.uniswap.org`）实现时遵守。  
前端类型定义：`packages/uniswap/src/features/fiatOnRamp/types.ts`  
各 POST 路由名与前端 `fiatOnRampAggregatorApi` 的 `url` 一一对应，路径片段见 `packages/uniswap/src/features/fiatOnRamp/forApiGatewayPaths.ts`（`FOR_GATEWAY_POST_SEGMENT`）。

---

## 1. GetCountry

**Request:** `POST` body `{}`

**Response 200:**

```json
{
  "countryCode": "string",
  "displayName": "string",
  "state": "string | undefined"
}
```

| 字段 | 类型 | 必填 |
| ---- | ---- | ---- |
| countryCode | string | ✓ |
| displayName | string | ✓ |
| state | string \| null \| undefined | ✓（可为 undefined） |

---

## 2. SupportedCountries

**Request:** `POST` body

```json
{
  "rampDirection": 0 | 1
}
```

- `rampDirection`: 可选，0=ONRAMP, 1=OFFRAMP

**Response 200:**

```json
{
  "supportedCountries": [
    {
      "countryCode": "string",
      "displayName": "string",
      "state": "string | undefined"
    }
  ]
}
```

| 字段 | 类型 | 必填 |
| ---- | ---- | ---- |
| supportedCountries | array | ✓ |
| supportedCountries[].countryCode | string | ✓ |
| supportedCountries[].displayName | string | ✓ |
| supportedCountries[].state | string \| undefined | ✓ |

---

## 3. SupportedTokens

**Request:** `POST` body

```json
{
  "fiatCurrency": "string",
  "countryCode": "string",
  "rampDirection": 0 | 1
}
```

**Response 200:**

```json
{
  "supportedTokens": [
    {
      "cryptoCurrencyCode": "string",
      "displayName": "string",
      "address": "string",
      "cryptoCurrencyChain": "string",
      "chainId": "string",
      "symbol": "string"
    }
  ]
}
```

| 字段 | 类型 | 必填 |
| ---- | ---- | ---- |
| supportedTokens | array | ✓ |
| supportedTokens[].cryptoCurrencyCode | string | ✓ |
| supportedTokens[].displayName | string | ✓ |
| supportedTokens[].address | string | ✓ |
| supportedTokens[].cryptoCurrencyChain | string | ✓ |
| supportedTokens[].chainId | string | ✓ |
| supportedTokens[].symbol | string | ✓ |

---

## 4. SupportedFiatCurrencies

**Request:** `POST` body

```json
{
  "countryCode": "string",
  "rampDirection": 0 | 1
}
```

**Response 200:**

```json
{
  "fiatCurrencies": [
    {
      "fiatCurrencyCode": "string",
      "displayName": "string",
      "symbol": "string"
    }
  ]
}
```

| 字段 | 类型 | 必填 |
| ---- | ---- | ---- |
| fiatCurrencies | array | ✓ |
| fiatCurrencies[].fiatCurrencyCode | string | ✓ |
| fiatCurrencies[].displayName | string | ✓ |
| fiatCurrencies[].symbol | string | ✓ |

---

## 5. Quote

**Request:** `POST` body

```json
{
  "countryCode": "string",
  "destinationCurrencyCode": "string",
  "sourceAmount": number,
  "sourceCurrencyCode": "string",
  "walletAddress": "string",
  "state": "string",
  "rampDirection": 0 | 1
}
```

**Response 200:**

```json
{
  "quotes": [ /* FORQuote[] | null */ ],
  "message": "string | null",
  "error": "string | null"
}
```

**FORQuote:**

| 字段 | 类型 | 必填 |
| ---- | ---- | ---- |
| countryCode | string \| null | ✓ |
| sourceAmount | number | ✓ |
| sourceCurrencyCode | string | ✓ |
| destinationAmount | number | ✓ |
| destinationCurrencyCode | string | ✓ |
| serviceProviderDetails | FORServiceProvider | ✓ |
| totalFee | number | ✓ |
| isMostRecentlyUsedProvider | boolean | ✓ |
| widgetUrl | string | 可选；若返回则客户端应直接打开该 URL，无需再请求 WidgetUrl（WEB-4417） |

**FORServiceProvider:**

| 字段 | 类型 | 必填 |
| ---- | ---- | ---- |
| serviceProvider | string | ✓ |
| name | string | ✓ |
| url | string | ✓ |
| logos | { darkLogo, lightLogo } | ✓ |
| paymentMethods | string[] | ✓ |
| supportUrl | string | 可选 |
| widgetUrl | string | 可选；在 TransferServiceProviders 列表中若返回则直接打开，无需再请求 TransferWidgetUrl（WEB-4417） |

---

## 6. TransferServiceProviders

**Request:** `POST` body `{}`

**Response 200:**

```json
{
  "serviceProviders": [ /* FORServiceProvider[] */ ]
}
```

---

## 7. WidgetUrl

**Request:** `POST` body

```json
{
  "sourceAmount": number,
  "sourceCurrencyCode": "string",
  "destinationCurrencyCode": "string",
  "countryCode": "string",
  "serviceProvider": "string",
  "walletAddress": "string",
  "externalSessionId": "string",
  "redirectUrl": "string"
}
```

**Response 200:**

```json
{
  "id": "string",
  "widgetUrl": "string"
}
```

| 字段 | 类型 | 必填 |
| ---- | ---- | ---- |
| id | string | ✓ |
| widgetUrl | string | ✓ |

---

## 8. TransferWidgetUrl

**Request:** `POST` body

```json
{
  "serviceProvider": "string",
  "walletAddress": "string",
  "externalSessionId": "string",
  "redirectUrl": "string"
}
```

**Response 200:** 同 WidgetUrl

---

## 9. OffRampWidgetUrl

**Request:** `POST` body

```json
{
  "sourceAmount": number,
  "baseCurrencyCode": "string",
  "refundWalletAddress": "string",
  "countryCode": "string",
  "quoteCurrencyCode": "string",
  "serviceProvider": "string",
  "externalSessionId": "string",
  "lockAmount": "string",
  "requestSource": "string",
  "externalTransactionId": "string",
  "externalCustomerId": "string",
  "redirectUrl": "string"
}
```

**Response 200:** 同 WidgetUrl

---

## 10. OffRampTransferDetails

**Request:** `POST` body

```json
{
  "sessionId": "string"
}
```

**Response 200:**

```json
{
  "chainId": "string",
  "provider": "string",
  "tokenAddress": "string",
  "baseCurrencyCode": "string",
  "baseCurrencyAmount": number,
  "depositWalletAddress": "string",
  "logos": {
    "darkLogo": "string",
    "lightLogo": "string",
    "darkFullLogo": "string",
    "lightFullLogo": "string"
  },
  "depositWalletAddressTag": "string",
  "errorCode": "string"
}
```

| 字段 | 类型 | 必填 |
| ---- | ---- | ---- |
| chainId | string | ✓ |
| provider | string | ✓ |
| tokenAddress | string | ✓ |
| baseCurrencyCode | string | ✓ |
| baseCurrencyAmount | number | ✓ |
| depositWalletAddress | string | ✓ |
| logos.darkLogo | string | ✓ |
| logos.lightLogo | string | ✓ |
| logos.darkFullLogo | string | ✓ |
| logos.lightFullLogo | string | ✓ |
| depositWalletAddressTag | string | 可选 |
| errorCode | string | 可选（错误时） |

---

## 11. Transaction

**Request:** `POST` body

```json
{
  "sessionId": "string",
  "forceFetch": boolean
}
```

**Response 200:**

```json
{
  "transaction": { /* FORTransaction */ }
}
```

**FORTransaction:**

| 字段 | 类型 | 必填 |
| ---- | ---- | ---- |
| id | string | ✓ |
| status | string | ✓ |
| sourceAmount | number | 可选 |
| sourceCurrencyCode | string | ✓ |
| destinationAmount | number | 可选 |
| destinationCurrencyCode | string | ✓ |
| destinationContractAddress | string | ✓ |
| serviceProviderDetails | FORServiceProvider | ✓ |
| cryptoDetails | FORCryptoDetails | ✓ |
| createdAt | string | ✓ |
| updatedAt | string | ✓ |
| externalSessionId | string | ✓ |

**FORCryptoDetails:**

| 字段 | 类型 | 必填 |
| ---- | ---- | ---- |
| walletAddress | string | ✓ |
| networkFee | number | ✓ |
| transactionFee | number | ✓ |
| totalFee | number | ✓ |
| blockchainTransactionId | string | ✓ |
| chainId | string | ✓ |

---

## Gateway 实施建议

1. **响应校验**：在返回客户端前，用 JSON Schema 或 Zod 校验响应是否符合本契约。
   - Server 侧实现：`server/src/utils/validateForApiResponse.ts`，`validateAndNormalizeForResponse()`。
2. **缺失字段补全**：例如 `logos` 缺少 `darkFullLogo`/`lightFullLogo` 时，用 `darkLogo`/`lightLogo` 作为 fallback。
   - 实现：`applyLogosFallback()` / `applyForResponseFallbacks()`。
3. **错误响应**：4xx/5xx 时返回 `{ errorCode, message }` 等统一格式。
   - 实现：`formatForErrorResponse(errorCode, message)`。
4. **类型同步**：契约变更时需同步更新 `packages/uniswap/src/features/fiatOnRamp/types.ts`。
