/**
 * Augmentation for @graphprotocol/graph-ts so template subclasses can override
 * static create/createWithContext with (address: Address) in TypeScript.
 * Reference: packages/uniswap-v2-subgraph/graph-ts.d.ts
 */
import '@graphprotocol/graph-ts';

declare module '@graphprotocol/graph-ts' {
  export class DataSourceTemplate {
    static create(nameOrParam: string | unknown, params?: string[] | unknown): void;
    static createWithContext(
      nameOrParam: string | unknown,
      params?: string[] | unknown,
      context?: unknown
    ): void;
  }
}
