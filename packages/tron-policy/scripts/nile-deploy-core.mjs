// Pure checks for Nile deployment transactions, shared by nile-deploy-server.mjs (Node) and
// nile-deploy.mjs (browser). Callers pass ethers in so the browser can use the vendored UMD build.
// Deployment options mirror prepare-nile-deploy.cjs.
import { chainIdFromGenesisBlockId } from './imtoken-probe-core.mjs';

export { chainIdFromGenesisBlockId };

export const NILE = Object.freeze({
  chainId: 3448148188,
  permit2: 'TCJjTtzwRJYPapGTdyJdKcr7MqkngRRWQx',
  permit2Hex: '4119a1957711e5714eb9958811ea5bc95155b9044f',
  networkLabel: 'TRON_NILE_3448148188',
});
export const MAINNET_USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
export const DEPLOY_OPTIONS = Object.freeze({ feeLimit: 1_000_000_000, userFeePercentage: 100, originEnergyLimit: 10_000_000 });
export const KINDS = Object.freeze({ token: 'NileMockUSDT', factory: 'Permit2PolicyFactory', factoryV3: 'Permit2PolicyFactoryV3' });
export const SIGNING_WINDOW_MS = 10 * 60 * 1000;
export const MIN_REMAINING_MS = 30 * 1000;

const HEX41 = /^41[0-9a-f]{40}$/;
const strip0x = (hex) => hex.replace(/^0x/i, '').toLowerCase();

export function hex41ToEvm(hex41) {
  const h = strip0x(hex41);
  if (!HEX41.test(h)) throw Error('Expected a 41-prefixed TRON hex address');
  return '0x' + h.slice(2);
}

// TRON derives a CreateSmartContract address from the transaction id and the deployer.
export function contractAddressFor(ethers, txID, ownerHex41) {
  const owner = strip0x(ownerHex41);
  if (!/^[0-9a-f]{64}$/.test(strip0x(txID)) || !HEX41.test(owner)) throw Error('Invalid txID or owner');
  return '41' + ethers.keccak256('0x' + strip0x(txID) + owner).slice(-40);
}

export function factoryConstructorArgs(ethers, { tokenHex41, permit2Hex41, permit2RuntimeHash }) {
  if (!/^0x[0-9a-f]{64}$/i.test(permit2RuntimeHash)) throw Error('Invalid Permit2 runtime hash');
  return [ethers.keccak256(ethers.toUtf8Bytes(NILE.networkLabel)), hex41ToEvm(tokenHex41), hex41ToEvm(permit2Hex41), permit2RuntimeHash.toLowerCase()];
}

export function expectedCreationCode(ethers, artifact, args = []) {
  const code = strip0x(artifact.evm.bytecode.object);
  if (!args.length) return code;
  return code + strip0x(new ethers.Interface(artifact.abi).encodeDeploy(args));
}

/** Problems with an unsigned TriggerSmartContract; any problem means it must not be signed. */
export function checkCallTx(ethers, tx, { ownerHex41, contractHex41, data, feeLimit, nowMs }) {
  const problems = [];
  const fail = (msg) => problems.push(msg);
  const owner = strip0x(ownerHex41 ?? '');
  const target = strip0x(contractHex41 ?? '');
  const calldata = strip0x(data ?? '');
  const raw = tx?.raw_data;
  const contracts = raw?.contract;
  const value = contracts?.[0]?.parameter?.value;
  if (!raw || !Array.isArray(contracts) || contracts.length !== 1 || contracts[0].type !== 'TriggerSmartContract' || !value) {
    return ['Not a single TriggerSmartContract transaction'];
  }
  if (!HEX41.test(owner) || !HEX41.test(target) || !/^[0-9a-f]{8,}$/.test(calldata)) fail('Invalid expectations');
  if (Array.isArray(tx.signature) ? tx.signature.length > 0 : tx.signature !== undefined) fail('Transaction is already signed');
  if (strip0x(String(value.owner_address)) !== owner) fail('owner_address is not the expected signer');
  if (strip0x(String(value.contract_address)) !== target) fail('contract_address is not the expected target');
  if (strip0x(String(value.data ?? '')) !== calldata) fail('Calldata differs from the locally encoded call');
  if (value.call_value !== undefined && Number(value.call_value) !== 0) fail('Call sends TRX');
  if (value.call_token_value !== undefined || value.token_id !== undefined) fail('Call sends TRC-10');
  if (Number(raw.fee_limit) !== feeLimit) fail('fee_limit differs');
  if (raw.data !== undefined) fail('Unexpected memo data');
  const rawHex = typeof tx.raw_data_hex === 'string' ? strip0x(tx.raw_data_hex) : '';
  const txID = typeof tx.txID === 'string' ? strip0x(tx.txID) : '';
  if (!/^[0-9a-f]{64}$/.test(txID) || !rawHex || ethers.sha256('0x' + rawHex).slice(2) !== txID) fail('txID is not sha256(raw_data_hex)');
  if (!rawHex.includes(calldata) || !rawHex.includes(owner) || !rawHex.includes(target)) fail('raw_data_hex does not carry the checked call');
  const remaining = Number(raw.expiration) - nowMs;
  if (!(remaining > 10_000)) fail('Transaction expired or about to expire; rebuild it');
  if (remaining > SIGNING_WINDOW_MS + 60_000) fail('Expiration is further out than the signing window');
  return problems;
}

/**
 * Returns { problems, summary }. Any problem means the transaction must not be signed.
 * raw_data_hex is matched against the JSON fields the wallet displays; the Node side additionally
 * runs tronweb's protobuf txCheck.
 */
export function checkDeployTx(ethers, tx, { kind, ownerHex41, creationCode, nowMs }) {
  const problems = [];
  const fail = (msg) => problems.push(msg);
  const owner = strip0x(ownerHex41 ?? '');
  const raw = tx?.raw_data;
  const contracts = raw?.contract;
  const value = contracts?.[0]?.parameter?.value;
  const nc = value?.new_contract;
  if (!KINDS[kind]) fail('Unknown deployment kind');
  if (!HEX41.test(owner)) fail('Invalid owner');
  if (!raw || !Array.isArray(contracts) || contracts.length !== 1 || contracts[0].type !== 'CreateSmartContract' || !nc) {
    return { problems: [...problems, 'Not a single CreateSmartContract transaction'], summary: null };
  }
  if (Array.isArray(tx.signature) ? tx.signature.length > 0 : tx.signature !== undefined) fail('Transaction is already signed');
  if (strip0x(String(value.owner_address)) !== owner) fail('owner_address is not the connected wallet');
  if (strip0x(String(nc.origin_address)) !== owner) fail('origin_address is not the connected wallet');
  if (nc.name !== KINDS[kind]) fail(`Contract name is not ${KINDS[kind]}`);
  if (strip0x(String(nc.bytecode)) !== creationCode) fail('Creation bytecode or constructor arguments differ from the local artifact');
  if (Number(nc.consume_user_resource_percent) !== DEPLOY_OPTIONS.userFeePercentage) fail('consume_user_resource_percent differs');
  if (Number(nc.origin_energy_limit) !== DEPLOY_OPTIONS.originEnergyLimit) fail('origin_energy_limit differs');
  if (nc.call_value !== undefined && Number(nc.call_value) !== 0) fail('Deployment sends TRX');
  if (nc.call_token_value !== undefined || value.call_token_value !== undefined || value.token_id !== undefined) fail('Deployment sends TRC-10');
  if (Number(raw.fee_limit) !== DEPLOY_OPTIONS.feeLimit) fail('fee_limit differs');
  if (raw.data !== undefined) fail('Unexpected memo data');
  const rawHex = typeof tx.raw_data_hex === 'string' ? strip0x(tx.raw_data_hex) : '';
  const txID = typeof tx.txID === 'string' ? strip0x(tx.txID) : '';
  if (!/^[0-9a-f]{64}$/.test(txID) || !rawHex || ethers.sha256('0x' + rawHex).slice(2) !== txID) fail('txID is not sha256(raw_data_hex)');
  if (!rawHex.includes(creationCode) || !rawHex.includes(owner)) fail('raw_data_hex does not carry the checked bytecode and owner');
  const remaining = Number(raw.expiration) - nowMs;
  if (!(remaining > MIN_REMAINING_MS)) fail('Transaction expired or about to expire; rebuild it');
  if (remaining > SIGNING_WINDOW_MS + 60_000) fail('Expiration is further out than the signing window');
  const summary = problems.length ? null : {
    kind,
    name: nc.name,
    ownerHex41: owner,
    expectedContractHex41: contractAddressFor(ethers, txID, owner),
    txID,
    feeLimitSun: DEPLOY_OPTIONS.feeLimit,
    expiration: Number(raw.expiration),
    creationCodeKeccak: ethers.keccak256('0x' + creationCode),
    creationCodeBytes: creationCode.length / 2,
  };
  return { problems, summary };
}
