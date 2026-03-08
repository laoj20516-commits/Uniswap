/**
 * Type definitions augmentation for @graphprotocol/graph-ts
 *
 * This file extends the DataSourceTemplate class to allow template subclasses
 * to override static methods with different signatures, which is valid in
 * AssemblyScript but requires type workarounds in TypeScript.
 *
 * Reference: Similar to how GraphQL generated types are handled in
 * packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts
 */

// Import to ensure we're augmenting the right module
import '@graphprotocol/graph-ts'

declare module '@graphprotocol/graph-ts' {
  /**
   * Extended DataSourceTemplate class that allows subclasses to override
   * static methods with different parameter types.
   *
   * In Graph Protocol subgraphs, template classes like Pool provide
   * user-friendly APIs (e.g., Pool.create(address: Address)) while
   * internally calling the base implementation with converted parameters.
   */
  export class DataSourceTemplate {
    /**
     * Creates a new data source instance from the template.
     * Base implementation: create(name: string, params: string[])
     * Subclasses can override with: create(address: Address)
     */
    static create(nameOrParam: string | unknown, params?: string[] | unknown): void

    /**
     * Creates a new data source instance with context.
     * Base implementation: createWithContext(name: string, params: string[], context: DataSourceContext)
     * Subclasses can override with: createWithContext(address: Address, context: DataSourceContext)
     */
    static createWithContext(
      nameOrParam: string | unknown,
      params?: string[] | unknown,
      context?: unknown
    ): void
  }
}

