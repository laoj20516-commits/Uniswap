import { createChain, canonicalJson } from '../../sync-node-tron/scripts/chain.mjs';
import { ethers, TronWeb, utils } from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import { hexAddress } from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {
  accountPermissionSnapshot,
  signWeightProblems, tallyAgainstPermission,
  transferEventsOf, usdtTransferCalldata,
} from '../../sync-node-tron/scripts/native-permission-core.mjs';

import { createReadonlyAccountQueries } from './tron-readonly-account.mjs';
import { networks } from './network-registry.mjs';
export { networks } from './network-registry.mjs';
const balanceAbi = new ethers.Interface(['function balanceOf(address) view returns (uint256)']);
const feeLimit = 100_000_000;
const validTx = tx => tx?.raw_data?.contract?.length === 1 && utils.transaction.txCheck(tx) === true;

export function parseTransferAmount(value, asset) {
  if (asset !== 'TRX' && asset !== 'USDT') throw Error('不支持的资产');
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,59})(?:\.\d{1,6})?$/.test(value)) {
    throw Error('请输入正数金额，最多六位小数');
  }
  const [whole, fraction = ''] = value.split('.');
  const amount = BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, '0'));
  if (amount <= 0n || (asset === 'TRX' && amount > BigInt(Number.MAX_SAFE_INTEGER))) {
    throw Error('金额超出范围');
  }
  return String(amount);
}

export function createReadScheduler({ now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  minIntervalMs = 250 } = {}) {
  let tail = Promise.resolve();
  let nextAt = 0;
  let pending = 0;
  const metrics = { requests: 0, rateLimited: 0, failed: 0 };
  function run(read) {
    if (pending >= 24) return Promise.reject(Object.assign(Error('RPC 请求队列繁忙'), { status: 429 }));
    pending++;
    const task = tail.then(async () => {
      for (let attempt = 0; ; attempt++) {
        const delay = nextAt - now();
        if (delay > 0) await sleep(delay);
        nextAt = now() + minIntervalMs;
        metrics.requests++;
        try { return await read(); }
        catch (error) {
          if (error.status !== 429 && !/HTTP 429/.test(error.message)) {
            metrics.failed++;
            throw error;
          }
          metrics.rateLimited++;
          nextAt = now() + 750 * 2 ** attempt;
          if (attempt === 2) {
            metrics.failed++;
            throw Object.assign(Error('链上查询暂时限流，请稍后刷新'), { status: 429 });
          }
        }
      }
    });
    tail = task.catch(() => {}).finally(() => { pending--; });
    return task;
  }
  return { run, snapshot: () => ({ ...metrics, pending }) };
}

export function createWalletChain(network, { nileServices, env = process.env, now = Date.now, chain,
  reads = createReadScheduler({now}) } = {}) {
  if (!Object.hasOwn(networks, network)) throw Error('UNSUPPORTED_TRON_NETWORK');
  const config = networks[network];
  const nile = network === 'Nile';
  const host = nile ? env.NILE_FULL_HOST || env.NILE_URL || config.host : config.host;
  chain ??= createChain({
    host,
    expectedChainId: Number(config.caip2.split(':')[1]),
    genesisCacheMs: 300_000,
    headers: !nile && env.SYNCNODE_TRONGRID_API_KEY ? { 'TRON-PRO-API-KEY': env.SYNCNODE_TRONGRID_API_KEY } : {},
  });
  const existing = nile ? nileServices : null;
  let identity;
  let identityUntil = 0;
  function verifyNetwork() {
    if (!identity || identityUntil && identityUntil <= now()) {
      identityUntil = 0;
      identity = reads.run(() => chain.assertChain()).then(() => { identityUntil = now() + 300_000; })
        .catch(error => { identity = null; throw error; });
    }
    return identity;
  }
  const publicAccounts = createReadonlyAccountQueries({
    verifyNetwork,
    normalizeAddress: hexAddress,
    formatAddress: address => TronWeb.address.fromHex(address),
    getAccount: address => reads.run(() => chain.getAccount(address)),
    getAccountResources: address => reads.run(() => chain.http('wallet/getaccountresource', {address, visible: false})),
  });
  return {
    ...publicAccounts,
    readMetrics: reads.snapshot,

    async health() {
      await verifyNetwork();
      return { chain: config.caip2, mode: config.mode, healthy: true };
    },

    async assets(owner) {
      await verifyNetwork();
      const address = hexAddress(owner);
      const [account, balance] = await Promise.all([
        reads.run(() => chain.getAccount(address)),
        reads.run(() => chain.view(config.token, balanceAbi, 'balanceOf', ['0x' + address.slice(2)])),
      ]);
      const sun = account?.balance ?? 0;
      if (!account || account.Error || account.code || !Number.isSafeInteger(sun) || sun < 0) throw Error('TRX 余额查询失败');
      return { trxSun: String(sun), usdtBaseUnits: String(balance), tokenHex41: config.token };
    },

    async history(owner) {
      await verifyNetwork();
      const root = 'v1/accounts/' + encodeURIComponent(owner) + '/transactions';
      const query = '?limit=20&only_confirmed=true';
      // Sequence requests to respect the public RPC's burst limit.
      const [account] = await Promise.allSettled([reads.run(() => chain.http(root + query))]);
      const [trc20] = await Promise.allSettled([
        reads.run(() => chain.http(root + '/trc20' + query + '&contract_address=' + TronWeb.address.fromHex(config.token))),
      ]);
      const read = (result, map) => {
        const data = result.status === 'fulfilled' && result.value?.data;
        return Array.isArray(data) ? { available: true, items: data.slice(0, 20).map(map) } : { available: false, items: [] };
      };
      return {
        account: read(account, tx => ({ id: tx.txID, time: tx.block_timestamp, type: tx.raw_data?.contract?.[0]?.type, status: tx.ret?.[0]?.contractRet })),
        trc20: read(trc20, tx => ({ id: tx.transaction_id, time: tx.block_timestamp, from: tx.from, to: tx.to, amount: tx.value })),
      };
    },

    async prepare({ owner, recipient, asset, amount }) {
      if (config.mode === 'READ_ONLY') throw Error('TRON_NETWORK_READ_ONLY');
      if (existing?.prepareWalletTransfer) return existing.prepareWalletTransfer({ owner, recipient, asset, amount });
      await chain.assertChain();
      const from = hexAddress(owner);
      const to = hexAddress(recipient);
      const data = asset === 'USDT' ? usdtTransferCalldata({ toHex41: to, amount }) : null;
      const tx = data
        ? await chain.buildTrigger({ ownerHex41: from, targetHex41: config.token, data, feeLimit, windowMs: 300_000 })
        : await chain.http('wallet/createtransaction', { owner_address: from, to_address: to, amount: Number(amount), visible: false });
      if (!validTx(tx) || tx.signature?.length || tx.raw_data.expiration <= now()) throw Error('节点返回的交易无效');
      const [contract] = tx.raw_data.contract;
      const value = contract.parameter?.value;
      const expected = data ? {
        owner_address: from, contract_address: config.token, data: data.slice(2),
        call_value: 0, call_token_value: 0, token_id: 0,
      } : { owner_address: from, to_address: to, amount: Number(amount) };
      const actual = data ? { call_value: 0, call_token_value: 0, token_id: 0, ...value } : value;
      if (contract.type !== (data ? 'TriggerSmartContract' : 'TransferContract') || (contract.Permission_id ?? 0) !== 0 ||
          canonicalJson(actual) !== canonicalJson(expected) || (tx.raw_data.fee_limit ?? 0) !== (data ? feeLimit : 0) ||
          tx.raw_data.data || tx.raw_data.auths?.length) throw Error('节点交易与请求不匹配');
      return { txID: tx.txID, raw_data: tx.raw_data, raw_data_hex: tx.raw_data_hex, visible: false };
    },

    async validate(owner, unsigned, result) {
      const candidate = result?.result?.transaction ?? result?.transaction ?? result?.result ?? result;
      const { signature } = candidate ?? {};
      if (!Array.isArray(signature) || signature.length < 1 || signature.length > 5 ||
          signature.some(item => typeof item !== 'string' || !/^[a-f0-9]{130}$/i.test(item)) ||
          candidate.txID !== unsigned.txID || candidate.raw_data_hex !== unsigned.raw_data_hex ||
          canonicalJson(candidate.raw_data) !== canonicalJson(unsigned.raw_data) || unsigned.raw_data.expiration <= now()) {
        throw Error('钱包签名结果与待签交易不匹配或交易已过期');
      }
      const signed = { ...unsigned, signature };
      if (existing?.validateWalletTransfer) return existing.validateWalletTransfer(owner, unsigned, signed);
      await chain.assertChain();
      const address = hexAddress(owner);
      const permission = accountPermissionSnapshot(await chain.getAccount(address), address).owner;
      const tally = tallyAgainstPermission(ethers, signed, permission);
      if (!tally.enough || signWeightProblems(await chain.signWeight(signed), { permissionId: 0, signers: tally.signers }).length) {
        throw Error('链上 Owner 权限未达到签名阈值');
      }
      return signed;
    },

    async broadcast() {
      throw Error('TRON_BROADCAST_DISABLED');
    },

    async receipt(row) {
      await chain.assertChain();
      const unsigned = row.unsigned;
      const query = { value: unsigned.txID };
      const info = await chain.http('walletsolidity/gettransactioninfobyid', query);
      if (!info?.id) return { status: 'pending' };
      if (info.id !== unsigned.txID || !Number.isSafeInteger(info.blockNumber) || info.blockNumber < 0) throw Error('链上回执标识无效');
      const [transaction, block] = await Promise.all([
        chain.http('walletsolidity/gettransactionbyid', query),
        chain.http('walletsolidity/getblockbynum', { num: info.blockNumber }),
      ]);
      const execution = transaction?.ret?.[0]?.contractRet;
      if (!validTx(transaction) || transaction.txID !== unsigned.txID ||
          transaction.raw_data_hex !== unsigned.raw_data_hex || !execution ||
          block?.block_header?.raw_data?.number !== info.blockNumber ||
          !block.transactions?.some(tx => tx.txID === unsigned.txID && tx.raw_data_hex === unsigned.raw_data_hex)) {
        throw Error('已固化交易与本地交易不匹配');
      }
      let success = execution === 'SUCCESS' && info.result !== 'FAILED' && (!info.receipt?.result || info.receipt.result === 'SUCCESS');
      if (success && row.asset === 'USDT') {
        const from = hexAddress(row.owner);
        const to = hexAddress(row.recipient);
        success = transferEventsOf(info, config.token).filter(event =>
          event.fromHex41 === from && event.toHex41 === to && event.amount === BigInt(row.amount)).length === 1;
      }
      return { status: success ? 'confirmed' : 'failed', blockNumber: info.blockNumber, txid: unsigned.txID };
    },
  };
}
