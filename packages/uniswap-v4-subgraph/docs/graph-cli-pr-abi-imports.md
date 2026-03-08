# PR: Only import used symbols in ABI-generated contract types

**提交位置:** <https://github.com/graphprotocol/graph-cli/compare> (从 fork 提 PR 到 `graphprotocol/graph-cli`)  
**分支建议:** `fix/abi-codegen-only-import-used-symbols`

## Description

ABI codegen currently imports a fixed list of symbols from `@graphprotocol/graph-ts` for every contract. Several of these (**Entity**, **JSONValue**, and sometimes **TypedMap**, **BigInt**) are never used in many generated files, which causes linter warnings and unnecessary code.

This PR changes the Ethereum ABI codegen so that generated contract files only import symbols that are actually used in the generated code.

## Changes

### 1. Remove always-unused imports

**Entity** and **JSONValue** are not referenced anywhere in the ABI codegen output. They are only used in schema codegen. Remove them from the ABI `generateModuleImports()` list.

**File:** `src/protocols/ethereum/codegen/abi.ts`

**Before:**

```ts
generateModuleImports() {
  const imports = [
    tsCodegen.moduleImports([
      'ethereum',
      'JSONValue',
      'TypedMap',
      'Entity',
      'Bytes',
      'Address',
      'BigInt',
    ], '@graphprotocol/graph-ts'),
  ];
  // ...
}
```

**After (minimal fix):**

```ts
generateModuleImports() {
  const imports = [
    tsCodegen.moduleImports([
      'ethereum',
      'TypedMap',
      'Bytes',
      'Address',
      'BigInt',
    ], '@graphprotocol/graph-ts'),
  ];
  // ...
}
```

(Optional next step: make this list conditional; see below.)

### 2. (Optional) Import only what the ABI needs

To go further, derive the import list from the ABI:

- **ethereum** – always include.
- **Bytes** – include if any event or function has a param/return type that is `bytes`, `bytes32`, or similar (e.g. from `ascTypeForEthereum` / ABI type walking).
- **Address** – include if any type is `address`.
- **BigInt** – include if any type is `int*` / `uint*`.
- **TypedMap** – include only if at least one contract function has multiple return values (the same condition used to generate the `toMap(): TypedMap<...>` method).

Implementation sketch:

- Add a helper that walks the ABI (events + callable functions and their inputs/outputs), maps each type to the required graph-ts symbol (Bytes, Address, BigInt), and records whether any function has multiple return values (for TypedMap).
- In `generateModuleImports()`, call this helper and build the import array as `['ethereum', ...requiredTypes]` (and add `'TypedMap'` when multi-return exists).

This keeps existing behavior for contracts that use all types, while making simple contracts (e.g. event-only or only address/bytes) import only `ethereum`, `Address`, `Bytes`, etc.

## Testing

- Run `graph codegen` on a subgraph that has:
  - A contract with only events (e.g. ArrakisHookFactory) → generated file should not import `TypedMap`, `Entity`, `JSONValue`; optionally not `BigInt` if there are no int/uint params.
  - A contract with view functions that return multiple values → generated file should still import `TypedMap` and use `toMap()`.
- Run existing codegen tests: `yarn test` (or the repo’s test command) in graph-cli.
- Build a real subgraph (e.g. uniswap-v4-subgraph) and run `graph build` to ensure AssemblyScript build still succeeds.

## Related

- Issue: [link to the issue you open, e.g. “ABI codegen imports unused symbols from graph-ts”]

## Checklist

- [ ] Removed unused `Entity` and `JSONValue` from ABI codegen imports.
- [ ] (Optional) Made imports conditional on ABI content.
- [ ] Codegen tests pass.
- [ ] Manual test: codegen + build on a subgraph with multiple ABIs (simple and complex).
