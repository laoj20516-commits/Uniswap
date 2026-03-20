/**
 * AWSJSON Resolver
 *
 * Resolves AWSJSON scalar type
 *
 * AWSJSON represents a JSON string that complies with RFC 8259.
 * AWSJSON is used for fields that need to store arbitrary JSON data,
 * such as protocolParameters, contents, viewerHeader, and signerHeader.
 *
 * This implementation is compatible with AWS AppSync's AWSJSON type
 * and matches the behavior of graphql-scalars' GraphQLJSON.
 */

import type { ValueNode } from 'graphql'
import type { Maybe } from '../../types/graphql.js'
import { parseSafe } from '../../types/scalars.js'

/**
 * AWSJSON scalar type - represents any JSON-serializable value
 * Compatible with AWS AppSync's AWSJSON type
 */
export type AWSJSONScalar = unknown

/**
 * AWSJSON scalar resolver
 *
 * AWSJSON represents a JSON string that complies with RFC 8259.
 * According to AWS AppSync documentation and graphql-scalars GraphQLJSON:
 * - Input: Accepts JSON strings and parses them, or accepts objects/arrays and keeps them as-is
 * - Output: Serializes objects/arrays to JSON strings
 *
 * This implementation matches the behavior of graphql-scalars' GraphQLJSON scalar.
 */
export const AWSJSONResolver = {
  /**
   * Parse value from variables (when passed as a variable)
   *
   * According to AWS AppSync and graphql-scalars:
   * - If value is a string, parse it as JSON
   * - If value is already an object/array, return as-is (no double parsing)
   *
   * @param value - The value to parse (can be string or already parsed object)
   * @returns Parsed JSON object/array/value
   */
  parseValue(value: Maybe<string>): Maybe<AWSJSONScalar> {
    // If it's already an object/array/null/undefined/boolean/number, return as-is
    // This matches graphql-scalars GraphQLJSON behavior
    if (typeof value === 'string') {
      const parsed = parseSafe(value)
      if (parsed === null) {
        throw new Error(
          `Invalid JSON or non-RFC8259 structure in AWSJSON parseValue. Value: ${value.substring(0, 100)}${value.length > 100 ? '...' : ''}`
        )
      }
      return parsed
    }
    // Return as-is for non-string values (object/array/null/undefined/boolean/number)
    return value
  },

  /**
   * Serialize value for output
   *
   * According to AWS AppSync and graphql-scalars:
   * - Always serialize to JSON string, even if input was already a string
   * - This ensures consistent output format
   * - null/undefined are serialized as "null" (valid JSON)
   *
   * @param value - The value to serialize (object/array/value)
   * @returns JSON string representation
   */
  serialize(value: Maybe<AWSJSONScalar>): string {
    // Always serialize to JSON string
    // JSON.stringify(null) returns "null", JSON.stringify(undefined) returns undefined (which becomes null in JSON)
    // This matches graphql-scalars GraphQLJSON behavior and AWS AppSync
    return JSON.stringify(value)
  },

  /**
   * Parse value from GraphQL AST (when passed as a literal in query)
   *
   * According to AWS AppSync and graphql-scalars:
   * - Only string literals are accepted in GraphQL queries
   * - Parse the string as JSON
   *
   * @param ast - GraphQL AST node
   * @returns Parsed JSON object/array/value
   */
  parseLiteral(ast: ValueNode): Maybe<AWSJSONScalar> {
    // Only string literals are valid for AWSJSON in GraphQL queries
    if (ast.kind === 'StringValue') {
      const strValue = ast.value as string
      const parsed = parseSafe(strValue)
      if (parsed === null) {
        const valuePreview = strValue.substring(0, 100)
        throw new Error(
          `Invalid JSON or non-RFC8259 structure in AWSJSON parseLiteral. Value: ${valuePreview}${strValue.length > 100 ? '...' : ''}`
        )
      }
      return parsed
    }
    throw new Error(`AWSJSON can only parse string literals in GraphQL queries, received: ${ast.kind}`)
  },
}

