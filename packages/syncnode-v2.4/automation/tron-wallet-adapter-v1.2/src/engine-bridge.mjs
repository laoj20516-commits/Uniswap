import {TronWeb} from 'tronweb';
import {
  BaseWallet, EvmWallet, LedgerEthHidStatusChecker, LedgerEthWebHid, LedgerEvmSigner, LedgerTrxHidStatusChecker,
  LedgerTrxSigner, LedgerTrxWebHid, TronWallet, checkAndReportXY, getAndUpdateAddressAssetPrecipitation,
  getAndUpdateTransactionRecord, getIndexedDBStorageInstance, initAnalyticsIndexedDBStorage, FunctionName, InitiatorType,
  STORE_NAME, TokenType, USDTContractAddress,
} from './index.ts';
import {bleConnection, disconnectBle, getLedgerTransportMode, setLedgerTransportMode, transportSupport} from './ledger-transport.mjs';

export const tron = new TronWallet();
export const evm = new EvmWallet();

export const generateMnemonic = () => BaseWallet.generateRandomMnemonic();
export const validateMnemonic = mnemonic => BaseWallet.validateMnemonic(mnemonic);

export function deriveAccount({mnemonic, accountIndex, addressIndex}) {
  const derive = wallet => {
    const path = wallet.derivePath({accountIndex, addressIndex});
    const privateKey = wallet.derivePrivateKey({mnemonic, path});
    return {path, privateKey, address: wallet.getAddressBy({privateKey})};
  };
  return {tron: derive(tron), evm: derive(evm)};
}

export function accountFromPrivateKey(privateKey) {
  return {
    tron: {path: '', privateKey, address: tron.getAddressBy({privateKey})},
    evm: {path: '', privateKey, address: evm.getAddressBy({privateKey})},
  };
}

export const nodeInfoFor = rpc => ({fullNode: rpc, solidityNode: rpc, eventServer: rpc, headers: {}});

// TronWeb's sign appends to transaction.signature in place; keep the verified unsigned copy untouched.
const detached = transaction => structuredClone(transaction);

export const tronTools = {
  signMessage: (privateKey, message, v2) => v2
    ? tron.signMessageV2({privateKey, data: message})
    : tron.signMessage({privateKey, data: message}),
  verifyMessage: (message, signature, address, v2) => v2
    ? tron.verifyMessageV2({data: message, signature})
    : tron.verifyMessage({data: message, signature, address}),
  signTypedData: (privateKey, data) => tron.signTypedData({privateKey, data}),
  verifyTypedData: (data, signature, address) => tron.verifyTypedData({data, signature, address}),
  signTransaction: (privateKey, transaction) => tron.signTransaction({privateKey, data: detached(transaction)}),
  multiSign: (privateKey, transaction, permissionId, rpc) => tron.multiSign({
    privateKey, data: detached(transaction), options: {permissionId, nodeInfo: nodeInfoFor(rpc)},
  }),
  sign: (privateKey, data, options) => tron.sign({privateKey, data: typeof data === 'string' ? data : detached(data), options}),
  validateAddress: address => tron.validateAddress({address}),
};

const toHex = bytes => '0x' + Buffer.from(bytes).toString('hex');

export const evmTools = {
  signMessage: (privateKey, message) => evm.signMessage({privateKey, data: message}),
  verifyMessage: (signature, message, address) => evm.verifyEthMessageSign(signature, message, address),
  signTypedData: (privateKey, data) => evm.signTypedData({privateKey, data}),
  async signTransaction(privateKey, unsigned, chainId, eip1559) {
    const common = evm.getCommonConfiguration({
      isSupportsEIP1559: eip1559, chain: chainId === 1 ? 1 : undefined,
      chainId: '0x' + chainId.toString(16), chainName: 'chain-' + chainId,
    });
    const signed = await evm.signTransaction({privateKey, data: {common, unSignedTransaction: unsigned}});
    return {raw: toHex(signed.serialize()), hash: toHex(signed.hash()), from: signed.getSenderAddress().toString()};
  },
  verifyTransaction: (unsigned, signature, address) => evm.verifyEthTransactionSign(unsigned, signature, address),
  validateAddress: address => evm.validateAddress({address}),
};

const ledgerKinds = {
  tron: {wallet: tron, hid: () => new LedgerTrxWebHid(), signer: () => new LedgerTrxSigner(), status: () => new LedgerTrxHidStatusChecker()},
  evm: {wallet: evm, hid: () => new LedgerEthWebHid(), signer: () => new LedgerEvmSigner(), status: () => new LedgerEthHidStatusChecker()},
};

export const ledger = {
  supported: () => transportSupport(),
  transport: getLedgerTransportMode,
  setTransport: setLedgerTransportMode,
  bleConnection,
  disconnectBle,
  status: kind => ledgerKinds[kind].status().getStatus(),
  derivePath: (kind, accountIndex, addressIndex) => ledgerKinds[kind].wallet.derivePath({accountIndex, addressIndex}),
  address: (kind, path) => ledgerKinds[kind].hid().getAddressByDefinePath({path}),
  available: (kind, addresses) => ledgerKinds[kind].hid().getAvailableAddress({addresses}),
  sign: (kind, data, path, options) =>
    ledgerKinds[kind].signer().ledgerSign({data: typeof data === 'string' ? data : detached(data), path, options}),
  signTypedData: (kind, data, path) => ledgerKinds[kind].signer().ledgerSignTypedData({data, path}),
};

const chainIds = {Mainnet: '0x2b6653dc', Nile: '0xcd8690dc'};
const usdtByNetwork = {Mainnet: USDTContractAddress.mainnet, Nile: USDTContractAddress.nile};
let storageReady = false;
let systemConfig = {isEncryptReportData: true};

function store(name, network) {
  if (!storageReady) {
    initAnalyticsIndexedDBStorage();
    storageReady = true;
  }
  const instance = getIndexedDBStorageInstance(name, chainIds[network]);
  if (!instance) throw Error('统计存储不可用');
  return instance;
}

const pending = async (name, network) => ((await store(name, network).getAll()) ?? []).filter(item => item.isNeedReport);
const markReported = (name, network, records) => store(name, network).setItems(records.map(item => ({...item, isNeedReport: false})));

async function trc20Balance(reader, contract, address) {
  const result = await reader.transactionBuilder.triggerConstantContract(contract, 'balanceOf(address)', {},
    [{type: 'address', value: address}], address);
  const hex = result?.constant_result?.[0];
  return typeof hex === 'string' && /^[\da-f]{1,64}$/i.test(hex) ? (BigInt('0x' + hex) / 1_000_000n).toString() : '0';
}

// sendStatistics has no TronLink endpoint in @tronlink/core; reports are handed to onReport for local review
// and stay pending (success: false) so nothing is silently marked as delivered.
export function createStatisticsDeps({network, rpc, onReport}) {
  const reader = new TronWeb({fullHost: rpc, timeout: 10_000});
  const deps = {
    async getOrCreateUuid(address) {
      const map = store(STORE_NAME.ADDRESS_UUID_MAP, network);
      const existing = await map.getItem(address);
      if (typeof existing?.uid === 'string') return existing.uid;
      const uid = crypto.randomUUID();
      await map.setItem({address, uid});
      return uid;
    },
    saveAssetPrecipitation: data => store(STORE_NAME.ASSET_PRECIPITATION, network).setItem(data),
    async loadAssetPrecipitation(address, date) {
      const uid = await deps.getOrCreateUuid(address);
      const rows = await store(STORE_NAME.ASSET_PRECIPITATION, network).getItemByIndex({indexName: 'uid_date', value: [uid, date]});
      return Array.isArray(rows) && rows.length ? rows[0] : null;
    },
    getAllNeedReportAssetPrecipitation: () => pending(STORE_NAME.ASSET_PRECIPITATION, network),
    updateAndDeleteReportedAssetPrecipitations: records => markReported(STORE_NAME.ASSET_PRECIPITATION, network, records),
    async loadTransactionRecords(address) {
      const uid = await deps.getOrCreateUuid(address);
      return (await store(STORE_NAME.TRANSACTION_RECORD, network).getItemByIndex({indexName: 'uid', value: uid})) ?? [];
    },
    setTransactionRecord: record => store(STORE_NAME.TRANSACTION_RECORD, network).setItem(record),
    getAllNeedReportTransactionRecords: () => pending(STORE_NAME.TRANSACTION_RECORD, network),
    updateAndDeleteReportedTransactionRecords: records => markReported(STORE_NAME.TRANSACTION_RECORD, network, records),
    checkIsNeedReportChain: async () => Object.hasOwn(chainIds, network),
    getSystemConfig: async () => ({...systemConfig}),
    updateSystemConfig: async config => { systemConfig = {...config}; },
    async getBalanceInfo(address) {
      const account = await reader.trx.getAccount(address);
      const trxBalance = (BigInt(account?.balance ?? 0) / 1_000_000n).toString();
      const usdtBalance = await trc20Balance(reader, usdtByNetwork[network], address);
      return {trxBalance, usdtBalance, totalBalanceInUSD: '0', realTokenUsd: '0'};
    },
    getAddressType: async () => 0,
    async sendStatistics(params) {
      onReport(params);
      return {success: false};
    },
  };
  return deps;
}

export const statistics = {
  recordAssets: (address, network, deps) => getAndUpdateAddressAssetPrecipitation(address, chainIds[network], deps),
  recordTrxTransfer: ({address, transaction, sun, cost}, deps) => getAndUpdateTransactionRecord({
    address, transactionRawData: transaction.raw_data, initiator: InitiatorType.TronLink, functionName: FunctionName.Transfer,
    selectedToken: {contractAddress: '_', id: '_', type: TokenType.TRX, precision: 6},
    tokenAmountWithoutDecimal: sun.toString(), transferCostInfo: cost,
  }, deps),
  report: deps => checkAndReportXY(deps),
  async list(network) {
    const [assets, transactions] = await Promise.all([
      store(STORE_NAME.ASSET_PRECIPITATION, network).getAll(),
      store(STORE_NAME.TRANSACTION_RECORD, network).getAll(),
    ]);
    return {assets: assets ?? [], transactions: transactions ?? []};
  },
};
