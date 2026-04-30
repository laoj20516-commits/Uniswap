/**
 * Protobuf Type Compatibility Utilities
 *
 * This module provides type helpers to work around ESM/CJS module system incompatibility
 * when using @bufbuild/protobuf with protobuf-generated types.
 *
 * Problem:
 * - @bufbuild/protobuf provides both ESM and CJS builds
 * - TypeScript's type system sees both versions, causing type conflicts
 * - Protobuf-generated types (from @uniswap/client-explore) may use different module systems
 * - PartialMessage<T> requires T extends Message<T>, but TypeScript can't verify this
 *
 * Solution:
 * - Manually implement PartialMessage logic without the Message constraint
 * - This is safe because protobuf-generated types always implement Message
 * - The runtime behavior is identical to using PartialMessage directly
 * - Uses proper types from @bufbuild/protobuf (Message, JsonValue) instead of any
 * - Properly handles JsonValue (which may include null) by checking at runtime
 */

import type { Message, JsonValue } from '@bufbuild/protobuf'

/**
 * Maybe type - represents a value that can be T or undefined
 *
 * This is a utility type commonly used in functional programming and GraphQL.
 * It's equivalent to: T | undefined
 *
 * Note: This type does NOT include null. If you need to represent T | null | undefined,
 * use T | null | undefined explicitly, or use T | null if you only need null.
 *
 * Local "maybe" helper type for protobuf compatibility.
 *
 * 注意：这里避免与 GraphQL 生成类型中的 `Maybe` 冲突，
 * 所以命名为 `ProtoMaybe` 而不是 `Maybe`，以防止 TypeScript
 * 对同名类型进行声明合并时报错。
 *
 * @template T - The base type
 * @example
 * ```typescript
 * const value: ProtoMaybe<string> = 'hello'     // valid
 * const value2: ProtoMaybe<string> = undefined  // valid
 * const value3: ProtoMaybe<string> = null       // ❌ Type error: null is not assignable to ProtoMaybe<string>
 * ```
 */
export type ProtoMaybe<T> = T | undefined

/**
 * Helper type to extract non-function properties from a type.
 * This mimics the behavior of PartialMessage but without the Message constraint.
 *
 * Type checking order matches the original PartialField implementation:
 * 1. Primitive types (Date, Uint8Array, bigint, boolean, string, number)
 * 2. Arrays and ReadonlyArrays (recursive)
 * 3. Message types (recursive)
 * 4. OneofSelectedMessage pattern ({ case: string; value: Message<M> })
 * 5. Generic oneof pattern ({ case: string | undefined; value?: unknown })
 * 6. Message maps ({ [key: string | number]: Message<U> })
 * 7. Fallback to original type
 */
type PartialFieldCompat<F> = F extends (Date | Uint8Array | bigint | boolean | string | number)
  ? F
  : F extends Array<infer U>
  ? Array<PartialFieldCompat<U>>
  : F extends ReadonlyArray<infer U>
  ? ReadonlyArray<PartialFieldCompat<U>>
  : F extends Message<infer U>
  ? PartialMessageCompat<U>
  : F extends { case: string; value: Message<infer V> }
  ? { case: F['case']; value: PartialMessageCompat<V> }
  : F extends { case: string | undefined; value?: unknown }
  ? F
  : F extends { [key: string | number]: Message<infer U> }
  ? { [key: string | number]: PartialMessageCompat<U> }
  : F

/**
 * Compatible PartialMessage type that works around ESM/CJS module incompatibility
 *
 * Usage:
 * ```typescript
 * import type { PartialMessageCompat } from '../utils/protobufTypes.js'
 *
 * function myFunction(request?: PartialMessageCompat<MyRequest>) {
 *   // ...
 * }
 * ```
 *
 * @template T - The protobuf-generated message type (e.g., ExploreStatsRequest)
 * @returns A type compatible with PartialMessage<T> that bypasses the Message constraint
 *
 * @note This manually implements PartialMessage logic to work around ESM/CJS module incompatibility.
 *       It's safe because protobuf-generated types always implement Message.
 *       The implementation properly handles JsonValue types (which may include null) by checking
 *       at runtime in type guards and helper functions.
 */
export type PartialMessageCompat<T> = {
  [P in keyof T as T[P] extends (...args: never[]) => unknown ? never : P]?: PartialFieldCompat<T[P]>
}

/**
 * Type guard to check if a value is a valid partial message
 * Useful for runtime validation
 *
 * Handles JsonValue (which may include null) by checking at runtime.
 * Only JsonObject and JsonValue[] will pass the check (typeof === 'object').
 *
 * @param value - The value to check (JsonValue or PartialMessageCompat<T>)
 * @returns true if value is a valid partial message object
 */
export function isPartialMessage<T>(value: ProtoMaybe<JsonValue | PartialMessageCompat<T>>): value is ProtoMaybe<PartialMessageCompat<T>> {
  return value !== undefined && value !== null && typeof value === 'object'
}

/**
 * Helper to safely extract fields from a partial message.
 * Handles both JsonValue (which may include undefined) and PartialMessageCompat formats.
 *
 * Properly handles JsonValue by checking at runtime - undefined values are filtered out.
 *
 * @param message - The partial message to extract fields from (JsonValue or PartialMessageCompat<T>)
 * @returns The extracted fields as a partial object, or undefined if message is falsy or not an object
 */
export function extractMessageFields<T extends Record<string, unknown>>(
  message: ProtoMaybe<JsonValue | PartialMessageCompat<T>>
): ProtoMaybe<PartialMessageCompat<T>> {
  if (!isPartialMessage(message)) {
    return undefined
  }
  return message as ProtoMaybe<PartialMessageCompat<T>>
}
