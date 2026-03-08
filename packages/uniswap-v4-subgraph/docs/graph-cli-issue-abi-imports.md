# Issue: ABI codegen imports unused symbols from @graphprotocol/graph-ts

**提交位置:** <https://github.com/graphprotocol/graph-cli/issues/new>  
**标题建议:** ABI codegen imports unused symbols (JSONValue, TypedMap, Entity, BigInt) from graph-ts

## Summary

`graph codegen` generates contract binding files that always import a fixed set of symbols from `@graphprotocol/graph-ts`:

- `ethereum`
- `JSONValue`
- `TypedMap`
- `Entity`
- `Bytes`
- `Address`
- `BigInt`

Many generated contracts (e.g. simple event-only ABIs like ArrakisHookFactory) **never use** `JSONValue`, `TypedMap`, `Entity`, or sometimes `BigInt`. Unused imports can:

1. Trigger linter warnings (unused variables)
2. Potentially contribute to AssemblyScript compiler edge cases when building subgraphs
3. Bloat the generated file and confuse readers

## Environment

- `@graphprotocol/graph-cli`: 0.64.1 (and likely earlier versions)
- `@graphprotocol/graph-ts`: 0.32.0

## Where it comes from

In the Ethereum ABI codegen, **module imports are hardcoded** and not derived from what the generated code actually uses:

**File:** `src/protocols/ethereum/codegen/abi.ts` (in graph-cli repo)  
**Method:** `generateModuleImports()`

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

## Actual usage in generated code

From reading the same codegen file:

- **ethereum** – Always used (e.g. `ethereum.Event`, `ethereum.SmartContract`, `ethereum.Value`, `ethereum.CallResult`).
- **Bytes** – Used when any event/call param or return type is `bytes` / `bytes32`.
- **Address** – Used when any event/call param or return type is `address`.
- **BigInt** – Used when any event/call param or return type is `int*` / `uint*`.
- **TypedMap** – Used only when a **contract has at least one function with multiple return values** (the generated `Result` class has `toMap(): TypedMap<string, ethereum.Value>`).
- **Entity** – **Not used** in ABI-generated code (Entity is for schema entities, not contract bindings).
- **JSONValue** – **Not used** in ABI-generated code.

So at least **Entity** and **JSONValue** are unused in every ABI-generated file; **TypedMap** and **BigInt** are unused when the ABI has no multi-return functions and no int/address/bytes params.

## Proposed solution

1. **Minimum change:** Stop importing **Entity** and **JSONValue** in ABI codegen, since they are never used in generated contract code.
2. **Better change:** Compute the set of used symbols from the ABI (e.g. by walking events and call functions and their param/return types) and only add:
   - `Bytes` if any type is bytes-like
   - `Address` if any type is address
   - `BigInt` if any type is int/uint
   - `TypedMap` if any function has multiple return values
   - Always: `ethereum`

Then pass only this set to `moduleImports(...)` so that generated files only import what they use.

## References

- graph-cli ABI codegen (compiled): `node_modules/@graphprotocol/graph-cli/dist/protocols/ethereum/codegen/abi.js`  
  - `generateModuleImports()` (around lines 45–63)  
  - `TypedMap` usage (around lines 336–342) for multi-return `toMap()`
- Upstream repo: <https://github.com/graphprotocol/graph-cli>
