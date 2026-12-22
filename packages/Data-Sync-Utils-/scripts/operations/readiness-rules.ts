import { ZeroAddress, getAddress, id } from 'ethers';
import type { DeploymentManifest } from '../../utils/deployments';
import type { NodeImplementationStatus } from '../ops/canary-target';
import {
  describeUpgradeStep,
  isDowngrade,
  type NodeUpgradeStep,
} from '../ops/upgrade-direction';
import type { Check } from './common';

/**
 * manifest.roles lists the EOAs granted Factory roles at deploy time. Once the
 * manifest names a Timelock, those EOAs are bootstrap holders that the handoff
 * renounces; Factory authority is then asserted by the timelock_factory_* checks.
 */
export function evaluateManifestRoleHolder(input: {
  name: string;
  roleName: string;
  account: string;
  held: boolean;
  timelock?: string;
  environment: DeploymentManifest['environment'];
}): Check {
  const account = getAddress(input.account);
  const evidence = { account, role: input.roleName, held: input.held };
  const isTimelock = input.timelock !== undefined && getAddress(input.timelock) === account;

  if (input.timelock === undefined || isTimelock) {
    return {
      name: input.name,
      status: input.held ? 'pass' : 'fail',
      message: input.held
        ? `${account} has ${input.roleName}`
        : `${account} is missing ${input.roleName}`,
      evidence,
    };
  }

  if (input.held) {
    return {
      name: input.name,
      status: input.environment === 'mainnet' ? 'fail' : 'warning',
      message: `Bootstrap holder ${account} still has ${input.roleName}; handoff renounce pending`,
      evidence,
    };
  }
  return {
    name: input.name,
    status: 'pass',
    message: `Bootstrap holder ${account} renounced ${input.roleName}; authority is on the Timelock`,
    evidence,
  };
}

export interface ImplementationRegistration {
  address: string;
  liveCodeHash: string | null;
  approved: boolean;
  approvedCodeHash: string;
}

function registrationFailure(registration: ImplementationRegistration): string | null {
  if (registration.liveCodeHash === null) return 'has no bytecode';
  if (!registration.approved) return 'is not approved in the Factory registry';
  if (registration.approvedCodeHash.toLowerCase() !== registration.liveCodeHash.toLowerCase()) {
    return 'code hash differs from the Factory registry';
  }
  return null;
}

/**
 * DataNode-first: new nodes are created on the DataNode template; SyncEngineV2
 * is an approved upgrade target. PIN_SYNCENGINE_TEMPLATE deployments pin
 * SyncEngine instead. A template rotated by governance to an implementation the
 * manifest never recorded is approved but unaccounted for, hence a warning.
 */
export function evaluateImplementationTemplate(input: {
  template: ImplementationRegistration;
  manifestDataNode?: string;
  manifestSyncEngine?: string;
}): Check {
  const template = getAddress(input.template.address);
  const evidence = {
    actual: template,
    expectedDataNode: input.manifestDataNode ? getAddress(input.manifestDataNode) : null,
    pinnedSyncEngine: input.manifestSyncEngine ? getAddress(input.manifestSyncEngine) : null,
    ...input.template,
  };
  const failure = registrationFailure(input.template);
  if (failure) {
    return {
      name: 'implementation_template',
      status: 'fail',
      message: `Factory template ${template} ${failure}`,
      evidence,
    };
  }
  if (evidence.expectedDataNode === template) {
    return {
      name: 'implementation_template',
      status: 'pass',
      message: `Factory template ${template} is the manifest DataNode (DataNode-first)`,
      evidence,
    };
  }
  if (evidence.pinnedSyncEngine === template) {
    return {
      name: 'implementation_template',
      status: 'pass',
      message: `Factory template ${template} is the manifest SyncEngine (PIN_SYNCENGINE_TEMPLATE)`,
      evidence,
    };
  }
  return {
    name: 'implementation_template',
    status: 'warning',
    message: `Factory template ${template} is approved but not recorded in the manifest`,
    evidence,
  };
}

export function evaluateSyncEngineRegistration(
  registration: ImplementationRegistration | undefined
): Check {
  if (!registration) {
    return {
      name: 'sync_engine_approved',
      status: 'warning',
      message: 'Manifest has no syncEngineImplementation',
    };
  }
  const address = getAddress(registration.address);
  const failure = registrationFailure(registration);
  return {
    name: 'sync_engine_approved',
    status: failure ? 'fail' : 'pass',
    message: failure
      ? `SyncEngine ${address} ${failure}`
      : `SyncEngine ${address} is approved with matching code hash`,
    evidence: registration,
  };
}

const SYNC_ENGINE_EMERGENCY_SIGNATURES = [
  'emergencyPause()',
  'unpause()',
  'rescueETH(address)',
  'rescueERC20(address,address)',
];
const SYNC_ENGINE_ONLY_SIGNATURES = new Set([
  'emergencyPause()',
  'rescueETH(address)',
  'rescueERC20(address,address)',
]);
const DATA_NODE_PAUSE_SIGNATURES = ['pause()', 'unpause()'];

function selectorPresence(bytecode: string, signatures: string[]) {
  const code = bytecode.toLowerCase();
  return signatures.map(signature => {
    const selector = id(signature).slice(2, 10);
    return { signature, selector, present: code.includes(selector) };
  });
}

/**
 * DataNode-first: DataNode exposes owner pause()/unpause(); emergencyPause and
 * rescue arrive with the SyncEngineV2 upgrade. A DataNode-phase node is a
 * warning (upgrade pending); a surface matching neither phase is a failure.
 */
export function evaluateNodeEmergencySurface(input: {
  node: string;
  implementationBytecode: string;
  evidence?: Record<string, unknown>;
}): Check {
  const node = getAddress(input.node);
  const engine = selectorPresence(input.implementationBytecode, SYNC_ENGINE_EMERGENCY_SIGNATURES);
  const dataNode = selectorPresence(input.implementationBytecode, DATA_NODE_PAUSE_SIGNATURES);
  const evidence = { ...input.evidence, functions: engine, dataNodeFunctions: dataNode };

  if (engine.every(item => item.present)) {
    return {
      name: 'node_owner_emergency_surface',
      status: 'pass',
      message: `${node}: owner pause/unpause/rescue selectors present`,
      evidence,
    };
  }
  const engineOnlyAbsent = engine
    .filter(item => SYNC_ENGINE_ONLY_SIGNATURES.has(item.signature))
    .every(item => !item.present);
  if (engineOnlyAbsent && dataNode.every(item => item.present)) {
    return {
      name: 'node_owner_emergency_surface',
      status: 'warning',
      message:
        `${node}: DataNode phase — owner pause/unpause present; emergencyPause/rescue pending SyncEngine upgrade`,
      evidence,
    };
  }
  return {
    name: 'node_owner_emergency_surface',
    status: 'fail',
    message: `${node}: owner pause/unpause/rescue selectors incomplete`,
    evidence,
  };
}

/**
 * The Factory does not reject downgrades, so a node whose effective upgrade
 * target is an older registry version would be rolled back by the next fleet
 * or node upgrade. Warning, not failure: the node itself is healthy.
 */
export function evaluateNodeUpgradeDirection(step: NodeUpgradeStep): Check {
  const downgrade = isDowngrade(step);
  return {
    name: 'node_upgrade_direction',
    status: downgrade ? 'warning' : 'pass',
    message: downgrade
      ? `${describeUpgradeStep(step)} — the next Factory upgrade would downgrade this node`
      : `${getAddress(step.node)}: Factory upgrade target is not older than the live implementation`,
    evidence: {
      currentImplementation: getAddress(step.currentImplementation),
      currentVersion: step.currentVersion.toString(),
      target: getAddress(step.target),
      targetVersion: step.targetVersion.toString(),
    },
  };
}

/**
 * A per-node proxyUpgradeTarget takes precedence over the template, so the
 * node stops following template rotations until the override is cleared.
 * node_implementation_code reports a pinned node as `fleet` (live equals the
 * effective target); this check makes the override visible on its own.
 */
export function evaluateNodeUpgradeOverride(input: {
  node: string;
  liveImplementation: string;
  template: string;
  override: string;
}): Check {
  const node = getAddress(input.node);
  const live = getAddress(input.liveImplementation);
  const template = getAddress(input.template);
  const override = getAddress(input.override);
  const evidence = { override, template, liveImplementation: live };
  if (override === ZeroAddress) {
    return {
      name: 'node_upgrade_override',
      status: 'pass',
      message: `${node}: no canary override; upgrades follow the template`,
      evidence,
    };
  }
  const detail = override === template
    ? `override equals template ${template}; it keeps the node there after the template changes`
    : override === live
      ? `pinned to live implementation ${live}; does not follow template ${template}`
      : `next upgrade goes to canary target ${override} (live ${live}), not template ${template}`;
  return {
    name: 'node_upgrade_override',
    status: 'warning',
    message: `${node}: ${detail} — clear with canary-clear once no longer needed`,
    evidence,
  };
}

export function nodeImplementationCheck(input: {
  node: string;
  implementation: string;
  effectiveTarget: string;
  status: NodeImplementationStatus;
  ok: boolean;
}): Check {
  const node = getAddress(input.node);
  const implementation = getAddress(input.implementation);
  const message = {
    fleet: `${node}: implementation ${implementation} matches the Factory upgrade target`,
    canary: `${node}: approved canary implementation ${implementation} ahead of ${input.effectiveTarget}`,
    untracked: `${node}: implementation ${implementation} differs from the Factory record`,
    unapproved: `${node}: implementation ${implementation} is not approved in the Factory registry`,
    'codehash-mismatch': `${node}: implementation ${implementation} code hash differs from the Factory registry`,
  }[input.status];
  return {
    name: 'node_implementation_code',
    status: input.ok ? 'pass' : 'fail',
    message,
    evidence: {
      implementation,
      effectiveTarget: getAddress(input.effectiveTarget),
      status: input.status,
    },
  };
}
