# Trading API 错误分类与状态码约定

与 OpenAPI/前端约定一致，便于排查与监控。

## 状态码与 errorCode

| 状态码 | errorCode | 含义 | 典型场景 |
| 400 | RequestValidationError | 请求体/参数格式错误、必填缺失、业务规则不通过 | 缺少 tokenIn/tokenOut、amount 为 0、chainId 不支持、滑点超界 |
| 404 | NotFound | 资源不存在 | 链 ID 合法但链信息未配置、订单 ID 不存在 |
| 500 | InternalServerError | 服务端内部错误 | 未分类异常、依赖服务不可用 |
| 500 | QuoteGenerationError | 报价生成失败或结果无效 | generateQuote 抛错、报价返回无 outputs |
| 500 | BlockchainError | 链/节点相关错误 | RPC 失败、token decimals 获取失败 |
| 501 | * (如 error.code) | 未实现或不可用 | 某路由类型暂未实现 |

## 校验分层

1. **parseRequestBody(req.body, 'XxxRequest')**：Schema 校验（类型、格式、必填）→ 失败即 400 RequestValidationError。
2. **业务校验**：chainId 是否在支持列表、amount > 0、滑点/deadline 界限 → 失败 400 RequestValidationError。
3. **服务调用**：generateQuote / 链上查询 等 → 抛错按类型映射为 500 QuoteGenerationError / BlockchainError 或 500 InternalServerError。

## 日志与监控

- 关键路径（如 POST /v1/quote）使用 **requestId** 贯穿请求生命周期，便于串联日志。
- 成功：logger.info 含 requestId、routing、durationMs。
- 失败：logger.error 含 requestId、errorCode、detail（及 stack 在非生产或 VERBOSE_LOGS）。
