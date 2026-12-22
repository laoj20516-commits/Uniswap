// Read-only evidence of what one TRC20 address returns from transfer(): for recent confirmed transfer()
// transactions involving an account, records the raw calldata, receipt result, raw contractResult and the
// matching Transfer event. Nothing is signed or sent. Historical balances are not queryable on TronGrid, so
// balance deltas are reported as unverified; the conclusion is scoped to this token address only.
//
//   node scripts/nile-token-return-evidence.mjs --token <base58> --account <base58> [--limit 10]
import fs from 'node:fs';
import path from 'node:path';
import { NILE } from './gov-core.mjs';
import { NILE_HOST, createChain, readEnvValue, root } from './chain.mjs';
import { decodeTransferLog } from './v33-indexer.mjs';
import { classifyTokenReturn } from './v33-deploy.mjs';
import { normalizeHex41 } from './v33-core.mjs';

const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');
const TRANSFER_SELECTOR = 'a9059cbb';

const args = { limit: 10 };
try {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--token' && argv[i + 1]) args.token = argv[(i += 1)];
    else if (argv[i] === '--account' && argv[i + 1]) args.account = argv[(i += 1)];
    else if (argv[i] === '--limit' && argv[i + 1]) args.limit = Number(argv[(i += 1)]);
    else throw Error('Unknown argument ' + argv[i]);
  }
  if (!normalizeHex41(args.token) || !normalizeHex41(args.account)) throw Error('--token and --account must be TRON addresses');
  if (!Number.isSafeInteger(args.limit) || args.limit < 1 || args.limit > 50) throw Error('--limit must be 1..50');
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}

try {
  const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
  const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers });
  await chain.assertChain();
  const tokenHex41 = normalizeHex41(args.token);
  const list = await chain.http(`v1/accounts/${args.account}/transactions/trc20?contract_address=${args.token}&limit=50&only_confirmed=true`);
  const rows = Array.isArray(list?.data) ? list.data : [];
  const evidence = [];
  for (const row of rows) {
    if (evidence.length >= args.limit) break;
    const tx = await chain.http('wallet/gettransactionbyid', { value: row.transaction_id });
    const c = tx?.raw_data?.contract?.[0];
    const data = String(c?.parameter?.value?.data ?? '').toLowerCase();
    if (c?.type !== 'TriggerSmartContract' || data.slice(0, 8) !== TRANSFER_SELECTOR) continue;
    if (normalizeHex41(c.parameter.value.contract_address) !== tokenHex41) continue;
    const callTo = '41' + data.slice(8 + 24, 8 + 64);
    const callAmount = BigInt('0x' + data.slice(8 + 64, 8 + 128));
    const caller = normalizeHex41(c.parameter.value.owner_address);
    const info = await chain.http('wallet/gettransactioninfobyid', { value: row.transaction_id });
    const raw = info?.contractResult?.[0] ?? '';
    const transfers = (info?.log ?? []).map(decodeTransferLog).filter((t) => t && t.emitterHex41 === tokenHex41);
    const matching = transfers.filter((t) => t.fromHex41 === caller && t.toHex41 === callTo && t.amount === callAmount);
    evidence.push({
      txId: row.transaction_id,
      blockNumber: info?.blockNumber ?? null,
      selector: TRANSFER_SELECTOR,
      callerHex41: caller,
      callToHex41: callTo,
      callAmount: callAmount.toString(10),
      contractRet: tx?.ret?.[0]?.contractRet ?? null,
      receiptResult: info?.receipt?.result ?? null,
      rawContractResult: raw,
      returnClass: classifyTokenReturn(raw, info?.receipt?.result === 'SUCCESS'),
      tokenTransferEvents: transfers.length,
      matchingTransferEvents: matching.length,
      balanceDelta: 'unverified (no historical balance API)',
    });
  }
  const out = path.join(root, 'cache', `token-return-evidence-${args.token}.local.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ network: 'nile', token: args.token, account: args.account, writtenAt: new Date().toISOString(), scope: 'this token address only', evidence }, null, 2) + '\n');
  for (const e of evidence) {
    console.log(`${e.txId}  receipt ${e.receiptResult}  return ${e.returnClass} (${e.rawContractResult || 'empty'})  matching Transfer events ${e.matchingTransferEvents}/${e.tokenTransferEvents}  amount ${e.callAmount}`);
  }
  console.log(`\n${evidence.length} transfer() transactions recorded in ${path.relative(root, out)}`);
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}
