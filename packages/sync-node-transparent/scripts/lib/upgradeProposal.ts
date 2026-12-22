/**
 * Pure encoding of Safe -> Timelock upgrade proposals. Kept free of the Hardhat runtime so
 * test/governance.test.ts can drive the real TimelockController with exactly what
 * scripts/propose-upgrade.ts prints.
 */
import { AbiCoder, keccak256, ZeroHash } from 'ethers';
import { ProxyAdmin__factory, TimelockController__factory } from '../../types/generated';

export interface UpgradeCall {
  proxyAdmin: string;
  nodeProxy: string;
  newImpl: string;
  initData: string;
}

export interface TimelockProposal {
  mode: 'single' | 'batch';
  operationId: string;
  scheduleData: string;
  executeData: string;
  targets: string[];
  payloads: string[];
}

export function encodeUpgradeCall(call: UpgradeCall): string {
  return ProxyAdmin__factory.createInterface().encodeFunctionData('upgradeAndCall', [
    call.nodeProxy,
    call.newImpl,
    call.initData,
  ]);
}

/**
 * One call -> schedule/execute; several -> one scheduleBatch/executeBatch, so the Safe signs a
 * single round. Each target is that node's own ProxyAdmin; all must be owned by the Timelock.
 */
export function buildTimelockProposal(
  calls: UpgradeCall[],
  salt: string,
  minDelay: number,
  predecessor: string = ZeroHash,
): TimelockProposal {
  if (calls.length === 0) {
    throw new Error('buildTimelockProposal needs at least one upgrade call');
  }
  const timelock = TimelockController__factory.createInterface();
  const coder = AbiCoder.defaultAbiCoder();
  const targets = calls.map((c) => c.proxyAdmin);
  const payloads = calls.map(encodeUpgradeCall);

  if (calls.length === 1) {
    return {
      mode: 'single',
      operationId: keccak256(
        coder.encode(['address', 'uint256', 'bytes', 'bytes32', 'bytes32'], [targets[0], 0, payloads[0], predecessor, salt]),
      ),
      scheduleData: timelock.encodeFunctionData('schedule', [targets[0], 0, payloads[0], predecessor, salt, minDelay]),
      executeData: timelock.encodeFunctionData('execute', [targets[0], 0, payloads[0], predecessor, salt]),
      targets,
      payloads,
    };
  }

  const values = calls.map(() => 0);
  return {
    mode: 'batch',
    operationId: keccak256(
      coder.encode(['address[]', 'uint256[]', 'bytes[]', 'bytes32', 'bytes32'], [targets, values, payloads, predecessor, salt]),
    ),
    scheduleData: timelock.encodeFunctionData('scheduleBatch', [targets, values, payloads, predecessor, salt, minDelay]),
    executeData: timelock.encodeFunctionData('executeBatch', [targets, values, payloads, predecessor, salt]),
    targets,
    payloads,
  };
}
