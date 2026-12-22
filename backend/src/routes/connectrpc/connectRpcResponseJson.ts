/**
 * ConnectRPC 响应转 JSON：与前端 `@connectrpc/connect` + `@bufbuild/protobuf` Unary 解析约定一致。
 * - `Message` 实例使用 `toJson()` 得到 proto JSON 映射（字段名与客户端 `service_pb` 一致，通常为 camelCase）。
 * - 无 `toJson` 时视为已是 plain object（测试或降级路径），原样返回。
 * - 使用 `toJson.call(msg)` 保持与 protobuf-es 实例方法一致的 `this` 绑定。
 *
 * @see packages/uniswap/src/data/rest — connect-query 消费与之一致的 JSON
 */
export function connectRpcResponseToJson(response: unknown): unknown {
  if (response == null) {return response}
  if (typeof response !== 'object') {return response}
  const msg = response as { toJson?: () => unknown }
  if (typeof msg.toJson === 'function') {
    return msg.toJson.call(msg)
  }
  return response
}
