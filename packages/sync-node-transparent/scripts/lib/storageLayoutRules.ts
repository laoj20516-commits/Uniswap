/**
 * Pure upgrade-safety rules for the strict line EmptyLogic -> DataNode -> SyncEngineV2 -> SyncEngineV3.
 * Kept free of Hardhat so test/storageLayoutRules.test.ts can exercise them with fabricated layouts.
 */
export type StorageEntry = { label: string; slot: string; offset: number; type: string };
export type ContractLayout = { storage: StorageEntry[]; types: Record<string, unknown> };
export type ChainLink = { name: string; directBases: string[] };

function describeEntry(e: StorageEntry): string {
  return `${e.label}@slot${e.slot}+${e.offset}:${e.type}`;
}

/**
 * The next implementation may only append sequential storage: every slot of `prev` must reappear
 * in `next` at the same index with the same label, slot, offset, and type.
 */
export function prefixViolations(prevName: string, prev: ContractLayout, nextName: string, next: ContractLayout): string[] {
  const violations: string[] = [];
  prev.storage.forEach((p, i) => {
    const n = next.storage[i];
    if (!n) {
      violations.push(`${prevName} -> ${nextName}: ${describeEntry(p)} was removed`);
      return;
    }
    if (n.label !== p.label || n.slot !== p.slot || n.offset !== p.offset || n.type !== p.type) {
      violations.push(`${prevName} -> ${nextName}: ${describeEntry(p)} became ${describeEntry(n)}`);
    }
  });
  return violations;
}

/** Each implementation must directly inherit its predecessor, so the line cannot silently fork. */
export function chainViolations(chain: ChainLink[]): string[] {
  const violations: string[] = [];
  for (let i = 1; i < chain.length; i++) {
    const prev = chain[i - 1];
    const next = chain[i];
    if (!next.directBases.includes(prev.name)) {
      violations.push(`${next.name} must directly inherit ${prev.name}; direct bases: [${next.directBases.join(', ')}]`);
    }
  }
  return violations;
}
