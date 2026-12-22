import {
  Contract,
  Interface,
  Signature,
  TypedDataEncoder,
  ZeroAddress,
  ZeroHash,
  concat,
  dataLength,
  getAddress,
  getCreate2Address,
  isAddress,
  keccak256,
  solidityPacked,
  toUtf8Bytes,
  type Provider,
  type Signer,
  type TransactionReceipt,
} from 'ethers';
import {
  getCompatibilityFallbackHandlerDeployment,
  getMultiSendCallOnlyDeployment,
  getProxyFactoryDeployment,
  getSafeL2SingletonDeployment,
  getSafeSingletonDeployment,
  type SingletonDeployment,
} from '@safe-global/safe-deployments';
import { getSingletonFactoryInfo } from '@safe-global/safe-singleton-factory';
import safeArtifact from '@safe-global/safe-smart-account/build/artifacts/contracts/Safe.sol/Safe.json';
import safeL2Artifact from '@safe-global/safe-smart-account/build/artifacts/contracts/SafeL2.sol/SafeL2.json';
/* eslint-disable max-len -- artifact paths are fixed by the published @safe-global/safe-smart-account layout */
import proxyArtifact from '@safe-global/safe-smart-account/build/artifacts/contracts/proxies/SafeProxy.sol/SafeProxy.json';
import proxyFactoryArtifact from '@safe-global/safe-smart-account/build/artifacts/contracts/proxies/SafeProxyFactory.sol/SafeProxyFactory.json';
import fallbackHandlerArtifact from '@safe-global/safe-smart-account/build/artifacts/contracts/handler/CompatibilityFallbackHandler.sol/CompatibilityFallbackHandler.json';
import multiSendCallOnlyArtifact from '@safe-global/safe-smart-account/build/artifacts/contracts/libraries/MultiSendCallOnly.sol/MultiSendCallOnly.json';
/* eslint-enable max-len */
import type { SafeTransactionBuilderFile } from './governance';

/** Version Safe{Wallet} currently deploys on Sepolia (config service `recommendedMasterCopyVersion`). */
export const SAFE_VERSION = '1.5.0';

/** The Safe singleton factory only gets a presigned deployment here; public chains already have it. */
export const LOCAL_SAFE_CHAIN_ID = 31337n;

/** Proxies carry no immutables, so every SafeProxy created by the v1.5.0 factory has this runtime. */
export const SAFE_PROXY_RUNTIME_CODE_HASH = keccak256(proxyArtifact.deployedBytecode);

const FALLBACK_HANDLER_SLOT = keccak256(toUtf8Bytes('fallback_manager.handler.address'));

export const safeInterface = new Interface(safeL2Artifact.abi);
const proxyFactoryInterface = new Interface(proxyFactoryArtifact.abi);
const multiSendInterface = new Interface(multiSendCallOnlyArtifact.abi);

export interface CanonicalSafeContract {
  name: string;
  address: string;
  codeHash: string;
  creationCode: string;
}

export interface CanonicalSafeContracts {
  safeL2: CanonicalSafeContract;
  safe: CanonicalSafeContract;
  proxyFactory: CanonicalSafeContract;
  fallbackHandler: CanonicalSafeContract;
  multiSendCallOnly: CanonicalSafeContract;
}

function canonicalEntry(
  name: string,
  deployment: SingletonDeployment | undefined,
  artifact: { bytecode: string; deployedBytecode: string },
): CanonicalSafeContract {
  const canonical = deployment?.deployments.canonical;
  if (!canonical) {
    throw new Error(`@safe-global/safe-deployments has no canonical ${name} v${SAFE_VERSION}`);
  }
  if (keccak256(artifact.deployedBytecode) !== canonical.codeHash) {
    throw new Error(`${name} artifact runtime code does not match the Safe registry code hash`);
  }
  return {
    name,
    address: getAddress(canonical.address),
    codeHash: canonical.codeHash,
    creationCode: artifact.bytecode,
  };
}

export function canonicalSafeContracts(): CanonicalSafeContracts {
  const filter = { version: SAFE_VERSION, released: true };
  return {
    safeL2: canonicalEntry('SafeL2', getSafeL2SingletonDeployment(filter), safeL2Artifact),
    safe: canonicalEntry('Safe', getSafeSingletonDeployment(filter), safeArtifact),
    proxyFactory: canonicalEntry('SafeProxyFactory', getProxyFactoryDeployment(filter), proxyFactoryArtifact),
    fallbackHandler: canonicalEntry(
      'CompatibilityFallbackHandler',
      getCompatibilityFallbackHandlerDeployment(filter),
      fallbackHandlerArtifact,
    ),
    multiSendCallOnly: canonicalEntry(
      'MultiSendCallOnly',
      getMultiSendCallOnlyDeployment(filter),
      multiSendCallOnlyArtifact,
    ),
  };
}

function requireProvider(signer: Signer): Provider {
  if (!signer.provider) {
    throw new Error('Signer must be connected to a provider');
  }
  return signer.provider;
}

async function requireLocalChain(provider: Provider): Promise<void> {
  const { chainId } = await provider.getNetwork();
  if (chainId !== LOCAL_SAFE_CHAIN_ID) {
    throw new Error(
      `Refusing to deploy Safe infrastructure on chain ${chainId}; ` +
        `only local chain ${LOCAL_SAFE_CHAIN_ID} is allowed. ` +
        'Public chains already host the canonical Safe contracts — create the Safe with Safe{Wallet}.',
    );
  }
}

/** Deploys the Safe singleton factory from its presigned transaction (same address as mainnet/Sepolia). */
export async function ensureSingletonFactory(funder: Signer): Promise<string> {
  const provider = requireProvider(funder);
  await requireLocalChain(provider);
  const info = getSingletonFactoryInfo(Number(LOCAL_SAFE_CHAIN_ID));
  if (!info) {
    throw new Error(`No presigned Safe singleton factory deployment for chain ${LOCAL_SAFE_CHAIN_ID}`);
  }
  const factory = getAddress(info.address);
  if ((await provider.getCode(factory)) !== '0x') {
    return factory;
  }
  const cost = BigInt(info.gasPrice) * BigInt(info.gasLimit);
  const balance = await provider.getBalance(info.signerAddress);
  if (balance < cost) {
    await (await funder.sendTransaction({ to: info.signerAddress, value: cost - balance })).wait();
  }
  await (await provider.broadcastTransaction(info.transaction)).wait();
  if ((await provider.getCode(factory)) === '0x') {
    throw new Error(`Safe singleton factory did not deploy at ${factory}`);
  }
  return factory;
}

/**
 * Deploys the official Safe v1.5.0 bytecode through the singleton factory with the zero salt,
 * which reproduces the canonical addresses used on Sepolia/mainnet. Every contract must end up
 * with the Safe registry runtime code hash, otherwise this throws.
 */
export async function ensureCanonicalSafeContracts(deployer: Signer): Promise<CanonicalSafeContracts> {
  const provider = requireProvider(deployer);
  const factory = await ensureSingletonFactory(deployer);
  const contracts = canonicalSafeContracts();
  for (const contract of Object.values(contracts)) {
    const predicted = getCreate2Address(factory, ZeroHash, keccak256(contract.creationCode));
    if (predicted !== contract.address) {
      throw new Error(`${contract.name}: CREATE2 address ${predicted} differs from canonical ${contract.address}`);
    }
    if ((await provider.getCode(contract.address)) === '0x') {
      await (await deployer.sendTransaction({ to: factory, data: concat([ZeroHash, contract.creationCode]) })).wait();
    }
    const runtimeHash = keccak256(await provider.getCode(contract.address));
    if (runtimeHash !== contract.codeHash) {
      throw new Error(
        `${contract.name} at ${contract.address} has code hash ${runtimeHash}, expected ${contract.codeHash}`
      );
    }
  }
  return contracts;
}

export interface SafeSetup {
  owners: string[];
  threshold: number;
  saltNonce: bigint;
}

function normalizeSetup(setup: SafeSetup): SafeSetup {
  const owners = setup.owners.map(owner => getAddress(owner));
  if (owners.length === 0 || new Set(owners).size !== owners.length || owners.includes(ZeroAddress)) {
    throw new Error('Safe owners must be a non-empty set of distinct non-zero addresses');
  }
  if (!Number.isSafeInteger(setup.threshold) || setup.threshold < 1 || setup.threshold > owners.length) {
    throw new Error(`Safe threshold must be between 1 and ${owners.length}`);
  }
  return { owners, threshold: setup.threshold, saltNonce: setup.saltNonce };
}

/** Creates a SafeL2 proxy the way Safe{Wallet} does on L2-flagged chains (Sepolia is `l2: true`). */
export async function createSafe(
  deployer: Signer,
  contracts: CanonicalSafeContracts,
  setup: SafeSetup,
): Promise<string> {
  const { owners, threshold, saltNonce } = normalizeSetup(setup);
  const initializer = safeInterface.encodeFunctionData('setup', [
    owners,
    threshold,
    ZeroAddress,
    '0x',
    contracts.fallbackHandler.address,
    ZeroAddress,
    0,
    ZeroAddress,
  ]);
  const factory = new Contract(contracts.proxyFactory.address, proxyFactoryInterface, deployer);
  const create = factory.getFunction('createProxyWithNonceL2');
  const predicted: unknown = await create.staticCall(contracts.safeL2.address, initializer, saltNonce);
  if (typeof predicted !== 'string') {
    throw new Error('SafeProxyFactory did not return a proxy address');
  }
  await (await create(contracts.safeL2.address, initializer, saltNonce)).wait();
  const safe = getAddress(predicted);
  if ((await requireProvider(deployer).getCode(safe)) === '0x') {
    throw new Error(`Safe proxy was not created at ${safe}`);
  }
  return safe;
}

export interface SafeState {
  address: string;
  version: string;
  owners: string[];
  threshold: bigint;
  nonce: bigint;
  singleton: string;
  fallbackHandler: string;
  proxyCodeHash: string;
}

function storageAddress(word: string): string {
  return getAddress(`0x${word.slice(-40)}`);
}

export async function readSafeState(provider: Provider, address: string): Promise<SafeState> {
  const safe = new Contract(address, safeInterface, provider);
  const [version, owners, threshold, nonce, singletonWord, handlerWord, code] = await Promise.all([
    safe.getFunction('VERSION')(),
    safe.getFunction('getOwners')(),
    safe.getFunction('getThreshold')(),
    safe.getFunction('nonce')(),
    provider.getStorage(address, 0),
    provider.getStorage(address, FALLBACK_HANDLER_SLOT),
    provider.getCode(address),
  ]);
  if (typeof version !== 'string' || !Array.isArray(owners) ||
      typeof threshold !== 'bigint' || typeof nonce !== 'bigint') {
    throw new Error(`${address} did not answer the Safe v${SAFE_VERSION} interface`);
  }
  return {
    address: getAddress(address),
    version,
    owners: owners.map(owner => getAddress(String(owner))),
    threshold,
    nonce,
    singleton: storageAddress(singletonWord),
    fallbackHandler: storageAddress(handlerWord),
    proxyCodeHash: keccak256(code),
  };
}

/** Throws unless `address` is a v1.5.0 SafeProxy pointing at the canonical SafeL2/Safe singleton. */
export async function assertCanonicalSafe(provider: Provider, address: string): Promise<SafeState> {
  const code = await provider.getCode(address);
  if (code === '0x') {
    throw new Error(`Safe ${address} has no deployed code`);
  }
  if (keccak256(code) !== SAFE_PROXY_RUNTIME_CODE_HASH) {
    throw new Error(`${address} is not an official Safe v${SAFE_VERSION} proxy (runtime code hash ${keccak256(code)})`);
  }
  const state = await readSafeState(provider, address);
  const canonical = canonicalSafeContracts();
  if (state.singleton !== canonical.safeL2.address && state.singleton !== canonical.safe.address) {
    throw new Error(`Safe ${address} delegates to non-canonical singleton ${state.singleton}`);
  }
  if (state.version !== SAFE_VERSION) {
    throw new Error(`Safe ${address} reports VERSION ${state.version}, expected ${SAFE_VERSION}`);
  }
  return state;
}

export const SafeOperation = { Call: 0, DelegateCall: 1 } as const;
export type SafeOperationType = (typeof SafeOperation)[keyof typeof SafeOperation];

export interface SafeTransactionData {
  to: string;
  value: bigint;
  data: string;
  operation: SafeOperationType;
}

export interface SafeTransaction extends SafeTransactionData {
  safeTxGas: bigint;
  baseGas: bigint;
  gasPrice: bigint;
  gasToken: string;
  refundReceiver: string;
  nonce: bigint;
}

const SAFE_TX_TYPES = {
  SafeTx: [
    { name: 'to', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'data', type: 'bytes' },
    { name: 'operation', type: 'uint8' },
    { name: 'safeTxGas', type: 'uint256' },
    { name: 'baseGas', type: 'uint256' },
    { name: 'gasPrice', type: 'uint256' },
    { name: 'gasToken', type: 'address' },
    { name: 'refundReceiver', type: 'address' },
    { name: 'nonce', type: 'uint256' },
  ],
};

/** No relayer refund: gas fields zero, so a failing inner call reverts the whole execTransaction (GS013). */
export function buildSafeTransaction(data: SafeTransactionData, nonce: bigint): SafeTransaction {
  return {
    to: getAddress(data.to),
    value: data.value,
    data: data.data,
    operation: data.operation,
    safeTxGas: 0n,
    baseGas: 0n,
    gasPrice: 0n,
    gasToken: ZeroAddress,
    refundReceiver: ZeroAddress,
    nonce,
  };
}

export function safeTransactionHash(chainId: bigint, safe: string, transaction: SafeTransaction): string {
  return TypedDataEncoder.hash({ chainId, verifyingContract: getAddress(safe) }, SAFE_TX_TYPES, transaction);
}

export interface OwnerSignature {
  owner: string;
  signature: string;
}

export async function signSafeTransaction(
  signer: Signer,
  chainId: bigint,
  safe: string,
  transaction: SafeTransaction,
): Promise<OwnerSignature> {
  const raw = await signer.signTypedData({ chainId, verifyingContract: getAddress(safe) }, SAFE_TX_TYPES, transaction);
  return { owner: getAddress(await signer.getAddress()), signature: Signature.from(raw).serialized };
}

/** Safe requires strictly ascending owner addresses in the packed signature blob. */
export function packSafeSignatures(signatures: OwnerSignature[]): string {
  const sorted = [...signatures].sort((a, b) => {
    const left = BigInt(a.owner);
    const right = BigInt(b.owner);
    return left < right ? -1 : left > right ? 1 : 0;
  });
  return concat(sorted.map(entry => entry.signature));
}

function safeCallArgs(transaction: SafeTransaction): unknown[] {
  return [
    transaction.to,
    transaction.value,
    transaction.data,
    transaction.operation,
    transaction.safeTxGas,
    transaction.baseGas,
    transaction.gasPrice,
    transaction.gasToken,
    transaction.refundReceiver,
  ];
}

export async function executeSafeTransaction(
  executor: Signer,
  safe: string,
  transaction: SafeTransaction,
  signatures: string,
): Promise<{ safeTxHash: string; receipt: TransactionReceipt }> {
  const provider = requireProvider(executor);
  const { chainId } = await provider.getNetwork();
  const contract = new Contract(safe, safeInterface, executor);
  const onChainHash: unknown = await contract.getFunction('getTransactionHash')(
    ...safeCallArgs(transaction),
    transaction.nonce,
  );
  const localHash = safeTransactionHash(chainId, safe, transaction);
  if (onChainHash !== localHash) {
    throw new Error(`EIP-712 SafeTx hash mismatch: local ${localHash}, Safe ${String(onChainHash)}`);
  }
  const response = await contract.getFunction('execTransaction')(...safeCallArgs(transaction), signatures);
  const receipt: TransactionReceipt | null = await response.wait();
  if (!receipt) {
    throw new Error('execTransaction was not mined');
  }
  const safeAddress = getAddress(safe);
  const eventNames = receipt.logs
    .filter(log => getAddress(log.address) === safeAddress)
    .map(log => safeInterface.parseLog({ topics: [...log.topics], data: log.data })?.name);
  if (eventNames.includes('ExecutionFailure') || !eventNames.includes('ExecutionSuccess')) {
    throw new Error(`Safe transaction ${localHash} did not emit ExecutionSuccess`);
  }
  return { safeTxHash: localHash, receipt };
}

/** Collects the owners' EIP-712 signatures for the Safe's current nonce and executes. */
export async function executeWithOwners(
  owners: Signer[],
  executor: Signer,
  safe: string,
  data: SafeTransactionData,
): Promise<{ safeTxHash: string; receipt: TransactionReceipt; transaction: SafeTransaction; signatures: string }> {
  const provider = requireProvider(executor);
  const { chainId } = await provider.getNetwork();
  const nonce: unknown = await new Contract(safe, safeInterface, provider).getFunction('nonce')();
  if (typeof nonce !== 'bigint') {
    throw new Error(`${safe} returned no Safe nonce`);
  }
  const transaction = buildSafeTransaction(data, nonce);
  const signatures = packSafeSignatures(
    await Promise.all(owners.map(owner => signSafeTransaction(owner, chainId, safe, transaction))),
  );
  const result = await executeSafeTransaction(executor, safe, transaction, signatures);
  return { ...result, transaction, signatures };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validates a Transaction Builder JSON file loaded from disk before it is signed. */
export function parseSafeTransactionBuilderFile(value: unknown): SafeTransactionBuilderFile {
  if (!isRecord(value) || value.version !== '1.0' ||
      typeof value.chainId !== 'string' || !/^\d+$/.test(value.chainId)) {
    throw new Error('Transaction Builder file must have version "1.0" and a decimal chainId');
  }
  const meta = value.meta;
  if (!isRecord(meta) || typeof meta.name !== 'string' || typeof meta.createdFromSafeAddress !== 'string' ||
      !isAddress(meta.createdFromSafeAddress)) {
    throw new Error('Transaction Builder file meta must name the Safe it was created from');
  }
  if (!Array.isArray(value.transactions)) {
    throw new Error('Transaction Builder file transactions must be an array');
  }
  const transactions = value.transactions.map((entry: unknown, index) => {
    if (!isRecord(entry) || typeof entry.to !== 'string' || !isAddress(entry.to) ||
        typeof entry.value !== 'string' || !/^\d+$/.test(entry.value) ||
        typeof entry.data !== 'string' || !/^0x(?:[0-9a-fA-F]{2})*$/.test(entry.data)) {
      throw new Error(`Transaction Builder transactions[${index}] must have address to, decimal value, hex data`);
    }
    return {
      to: getAddress(entry.to),
      value: entry.value,
      data: entry.data,
      contractMethod: null,
      contractInputsValues: null,
    };
  });
  return {
    version: '1.0',
    chainId: value.chainId,
    createdAt: typeof value.createdAt === 'number' ? value.createdAt : 0,
    meta: {
      name: meta.name,
      description: typeof meta.description === 'string' ? meta.description : '',
      txBuilderVersion: typeof meta.txBuilderVersion === 'string' ? meta.txBuilderVersion : '',
      createdFromSafeAddress: getAddress(meta.createdFromSafeAddress),
      createdFromOwnerAddress: typeof meta.createdFromOwnerAddress === 'string' ? meta.createdFromOwnerAddress : '',
      checksum: typeof meta.checksum === 'string' ? meta.checksum : '',
    },
    transactions,
  };
}

/**
 * Turns a Transaction Builder file into the single Safe transaction Safe{Wallet} would propose:
 * one entry is a plain CALL, several are batched through MultiSendCallOnly via DELEGATECALL.
 */
export function safeTransactionFromBuilder(
  bundle: SafeTransactionBuilderFile,
  safe: string,
  chainId: bigint,
  contracts: CanonicalSafeContracts,
): SafeTransactionData {
  if (BigInt(bundle.chainId) !== chainId) {
    throw new Error(`Transaction Builder file targets chain ${bundle.chainId}, connected chain is ${chainId}`);
  }
  if (getAddress(bundle.meta.createdFromSafeAddress) !== getAddress(safe)) {
    throw new Error(`Transaction Builder file was built for Safe ${bundle.meta.createdFromSafeAddress}, not ${safe}`);
  }
  const entries = bundle.transactions;
  if (entries.length === 0) {
    throw new Error('Transaction Builder file contains no transactions');
  }
  if (entries.length === 1) {
    const [entry] = entries;
    return { to: getAddress(entry.to), value: BigInt(entry.value), data: entry.data, operation: SafeOperation.Call };
  }
  const packed = concat(
    entries.map(entry =>
      solidityPacked(
        ['uint8', 'address', 'uint256', 'uint256', 'bytes'],
        [SafeOperation.Call, getAddress(entry.to), BigInt(entry.value), dataLength(entry.data), entry.data],
      ),
    ),
  );
  return {
    to: contracts.multiSendCallOnly.address,
    value: 0n,
    data: multiSendInterface.encodeFunctionData('multiSend', [packed]),
    operation: SafeOperation.DelegateCall,
  };
}
