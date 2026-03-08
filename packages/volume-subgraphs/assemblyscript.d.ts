/**
 * Type definitions for AssemblyScript types used in Graph Protocol subgraph code.
 * Used by graph-cli (AssemblyScript) and for IDE type-checking; TypeScript doesn't define these.
 * Reference: packages/uniswap-v2-subgraph/assemblyscript.d.ts
 */

// AssemblyScript integer types
type i8 = number;
type i16 = number;
type i32 = number;
type i64 = bigint;

type u8 = number;
type u16 = number;
type u32 = number;
type u64 = bigint;

type f32 = number;
type f64 = number;
type bool = boolean;

declare function changetype<T>(value: unknown): T;
declare function assert(condition: unknown, message?: string): void;
