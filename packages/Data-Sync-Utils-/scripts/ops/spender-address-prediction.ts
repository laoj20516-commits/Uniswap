import { Contract, Interface, getAddress, id, type Provider } from 'ethers';
import type { ScheduledSpender } from '../../utils/governance-operations';

/**
 * SyncNodeFactory deploys nodes with CREATE2 and exposes
 * `predictSpenderAddress(owner)`. Factories deployed before that change use
 * CREATE and lack the function, so support is detected from the runtime code
 * (solc's dispatcher pushes each 4-byte selector with PUSH4 = 0x63) rather
 * than from a failed call, which cannot be told apart from an RPC error.
 */
export const PREDICT_SPENDER_ADDRESS_SELECTOR = id('predictSpenderAddress(address)').slice(0, 10);

export type SpenderAddressPrediction =
  | { supported: true; address: string }
  | { supported: false; reason: string };

export function factorySupportsSpenderPrediction(runtimeCode: string | undefined): boolean {
  if (!runtimeCode || runtimeCode === '0x') return false;
  return runtimeCode.toLowerCase().includes(`63${PREDICT_SPENDER_ADDRESS_SELECTOR.slice(2)}`);
}

export async function predictNextSpenderAddress(input: {
  factory: string;
  getCode: (address: string) => Promise<string | undefined>;
  predict: () => Promise<string>;
}): Promise<SpenderAddressPrediction> {
  const code = await input.getCode(input.factory);
  if (!code || code === '0x') {
    throw new Error(`No contract code at factory ${getAddress(input.factory)}`);
  }
  if (!factorySupportsSpenderPrediction(code)) {
    return {
      supported: false,
      reason:
        `Factory ${getAddress(input.factory)} has no predictSpenderAddress ` +
        '(pre-CREATE2 deployment); the node address is only known after the transaction',
    };
  }
  return { supported: true, address: getAddress(await input.predict()) };
}

/** A CREATE2 factory must deploy exactly where it predicted; anything else is a broken invariant. */
export function assertCreatedSpenderMatchesPrediction(
  prediction: SpenderAddressPrediction,
  created: string
): void {
  if (!prediction.supported) return;
  if (getAddress(created) !== prediction.address) {
    throw new Error(
      `Created node ${getAddress(created)} differs from predicted address ${prediction.address}`
    );
  }
}

const factoryCreateInterface = new Interface([
  'function createSpender(address owner)',
  'function predictSpenderAddress(address owner) view returns (address)',
  'function spenderNonces(address owner) view returns (uint256)',
  'function implementationTemplate() view returns (address)',
  'event SpenderCreated(address indexed owner, address indexed spender)',
]);

/** Owner argument of Factory `createSpender(owner)` calldata; undefined for any other call. */
export function createSpenderOwnerOfCall(data: string): string | undefined {
  const call = factoryCreateInterface.parseTransaction({ data });
  return call?.name === 'createSpender' ? getAddress(String(call.args[0])) : undefined;
}

export type CreateSpenderPrediction =
  | ({ supported: true } & ScheduledSpender)
  | { supported: false; reason: string };

/** Address, owner nonce and template read at one block, so the three always belong together. */
export async function readCreateSpenderPrediction(
  factory: string,
  owner: string,
  provider: Provider
): Promise<CreateSpenderPrediction> {
  const blockTag = await provider.getBlockNumber();
  const contract = new Contract(factory, factoryCreateInterface, provider);
  const prediction = await predictNextSpenderAddress({
    factory,
    getCode: address => provider.getCode(address, blockTag),
    predict: () => contract.predictSpenderAddress(owner, { blockTag }),
  });
  if (!prediction.supported) return prediction;
  const [ownerNonce, template] = await Promise.all([
    contract.spenderNonces(owner, { blockTag }),
    contract.implementationTemplate({ blockTag }),
  ]);
  return {
    supported: true,
    owner: getAddress(owner),
    address: prediction.address,
    ownerNonce: BigInt(ownerNonce).toString(),
    template: getAddress(String(template)),
  };
}

export interface CreateSpenderCheck {
  owner: string;
  prediction: CreateSpenderPrediction;
  expected?: ScheduledSpender;
}

/**
 * Re-predicts a create-spender operation against current chain state. When the
 * operation carries the address it was scheduled with, a moved address is refused:
 * that address may already have been handed out (e.g. as a Permit2 spender).
 * Returns undefined for calldata that is not `createSpender`.
 */
export async function checkCreateSpenderOperation(input: {
  factory: string;
  data: string;
  expected?: ScheduledSpender;
  provider: Provider;
}): Promise<CreateSpenderCheck | undefined> {
  const owner = createSpenderOwnerOfCall(input.data);
  if (!owner) {
    if (input.expected) {
      throw new Error('operation.expectedSpender is only valid on a createSpender operation');
    }
    return undefined;
  }
  const { expected } = input;
  if (expected && expected.owner !== owner) {
    throw new Error(
      `operation.expectedSpender.owner ${expected.owner} does not match createSpender(${owner})`
    );
  }
  const prediction = await readCreateSpenderPrediction(input.factory, owner, input.provider);
  if (expected) {
    if (!prediction.supported) throw new Error(prediction.reason);
    if (prediction.address !== expected.address) {
      throw new Error(
        `拒绝执行：createSpender(${owner}) 排期时预测地址是 ${expected.address}` +
          `（owner 序号 ${expected.ownerNonce}，模板 ${expected.template}），` +
          `现在会部署到 ${prediction.address}` +
          `（owner 序号 ${prediction.ownerNonce}，模板 ${prediction.template}）。` +
          '排期后模板被替换或该 owner 已先创建了节点；已告知的地址会失效。' +
          '请在 Safe 里 cancel 这个操作，再重新 safe:prepare'
      );
    }
  }
  return { owner, prediction, ...(expected ? { expected } : {}) };
}

/** Nodes announced by the Factory's SpenderCreated events in a receipt. */
export function createdSpendersFromLogs(
  factory: string,
  logs: ReadonlyArray<{ address: string; topics: ReadonlyArray<string>; data: string }>
): Array<{ owner: string; spender: string }> {
  const factoryAddress = getAddress(factory);
  const created: Array<{ owner: string; spender: string }> = [];
  for (const log of logs) {
    if (getAddress(log.address) !== factoryAddress) continue;
    const parsed = factoryCreateInterface.parseLog({ topics: [...log.topics], data: log.data });
    if (parsed?.name !== 'SpenderCreated') continue;
    created.push({
      owner: getAddress(String(parsed.args.owner)),
      spender: getAddress(String(parsed.args.spender)),
    });
  }
  return created;
}

/** Exactly one SpenderCreated for `owner`, at the predicted address when the factory predicts. */
export function assertCreateSpenderReceipt(
  check: CreateSpenderCheck,
  factory: string,
  logs: ReadonlyArray<{ address: string; topics: ReadonlyArray<string>; data: string }>
): string {
  const created = createdSpendersFromLogs(factory, logs);
  const [only] = created;
  if (created.length !== 1 || !only || only.owner !== check.owner) {
    throw new Error(
      `Expected one SpenderCreated(${check.owner}) from ${getAddress(factory)}, got ${JSON.stringify(created)}`
    );
  }
  assertCreatedSpenderMatchesPrediction(check.prediction, only.spender);
  return only.spender;
}
