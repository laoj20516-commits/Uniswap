import { getAddress, ZeroAddress } from 'ethers';

/** Resolve Factory upgrade target the same way SyncNodeFactory does on-chain. */
export function resolveEffectiveUpgradeTarget(
  implementationTemplate: string,
  proxyUpgradeTarget: string
): string {
  const template = getAddress(implementationTemplate);
  if (
    !proxyUpgradeTarget ||
    proxyUpgradeTarget === ZeroAddress ||
    proxyUpgradeTarget.toLowerCase() === ZeroAddress
  ) {
    return template;
  }
  return getAddress(proxyUpgradeTarget);
}

export function describeCanaryState(input: {
  node: string;
  implementationTemplate: string;
  proxyUpgradeTarget: string;
  currentImplementation?: string;
}): {
  node: string;
  implementationTemplate: string;
  proxyUpgradeTarget: string;
  effectiveTarget: string;
  hasCanaryOverride: boolean;
  currentMatchesEffective?: boolean;
} {
  const effectiveTarget = resolveEffectiveUpgradeTarget(
    input.implementationTemplate,
    input.proxyUpgradeTarget
  );
  const hasCanaryOverride =
    effectiveTarget.toLowerCase() !==
    getAddress(input.implementationTemplate).toLowerCase();
  const result: {
    node: string;
    implementationTemplate: string;
    proxyUpgradeTarget: string;
    effectiveTarget: string;
    hasCanaryOverride: boolean;
    currentMatchesEffective?: boolean;
  } = {
    node: getAddress(input.node),
    implementationTemplate: getAddress(input.implementationTemplate),
    proxyUpgradeTarget:
      !input.proxyUpgradeTarget || input.proxyUpgradeTarget === ZeroAddress
        ? ZeroAddress
        : getAddress(input.proxyUpgradeTarget),
    effectiveTarget,
    hasCanaryOverride,
  };

  if (input.currentImplementation) {
    result.currentMatchesEffective =
      getAddress(input.currentImplementation).toLowerCase() ===
      effectiveTarget.toLowerCase();
  }

  return result;
}

export type NodeImplementationStatus =
  | 'fleet'
  | 'canary'
  | 'untracked'
  | 'unapproved'
  | 'codehash-mismatch';

/**
 * Classify a node's live ERC1967 implementation against Factory records.
 * A node that finished a canary (override cleared) legitimately runs an
 * approved implementation ahead of implementationTemplate.
 */
export function classifyNodeImplementation(input: {
  liveImplementation: string;
  effectiveTarget: string;
  factoryRecordedImplementation: string;
  approved: boolean;
  approvedCodeHash: string;
  liveCodeHash: string;
}): { status: NodeImplementationStatus; ok: boolean } {
  const live = getAddress(input.liveImplementation);
  if (live !== getAddress(input.factoryRecordedImplementation)) {
    return { status: 'untracked', ok: false };
  }
  if (!input.approved) {
    return { status: 'unapproved', ok: false };
  }
  if (input.approvedCodeHash.toLowerCase() !== input.liveCodeHash.toLowerCase()) {
    return { status: 'codehash-mismatch', ok: false };
  }
  return {
    status: live === getAddress(input.effectiveTarget) ? 'fleet' : 'canary',
    ok: true,
  };
}
