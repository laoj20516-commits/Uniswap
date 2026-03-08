/**
 * Type definitions for AssemblyScript types used in Graph Protocol generated files.
 * These types are used by the Graph Protocol subgraph runtime (AssemblyScript),
 * but TypeScript doesn't recognize them natively.
 */

// AssemblyScript integer types
type i8 = number;
type i16 = number;
type i32 = number;
type i64 = bigint;

// AssemblyScript unsigned integer types
type u8 = number;
type u16 = number;
type u32 = number;
type u64 = bigint;

// AssemblyScript floating point types
type f32 = number;
type f64 = number;

// AssemblyScript boolean type (same as TypeScript boolean)
type bool = boolean;

// AssemblyScript global functions
/**
 * Type assertion function in AssemblyScript/Graph Protocol.
 * Converts a value from the store (typically Entity | null) to the specified type.
 * Used primarily with store.get() and store.get_in_block() return values.
 *
 * @param value - The value to convert, typically from store.get() or store.get_in_block()
 * @returns The value cast to type T
 */
declare function changetype<T>(value: unknown): T;

/**
 * Assertion function in AssemblyScript/Graph Protocol.
 * Throws an error if the condition is falsy (null, undefined, false, 0, etc.).
 * In AssemblyScript, any value can be used as a condition.
 *
 * @param condition - The condition to check (any value that can be truthy/falsy)
 * @param message - Optional error message to include in the thrown error
 */
declare function assert(condition: unknown, message?: string): void;

