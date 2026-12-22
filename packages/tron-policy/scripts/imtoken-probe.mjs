// Read-only capability probe for the imToken TRON DApp browser. It never calls trx.sign,
// sendRawTransaction or contract().send(); the only wallet prompt is an unusable TIP-712 signature.
import {
  MAINNET,
  NILE_CHAIN_ID,
  assertProbeIsUnusable,
  buildProbeTypedData,
  chainIdFromGenesisBlockId,
  tronHexToEvm,
  verifyProbeSignature,
} from './imtoken-probe-core.mjs';

const $ = (id) => document.getElementById(id);
const report = { startedAt: new Date().toISOString(), environment: null, readOnly: null, signatures: [] };
let pollTimer = null;
let readOnlyPassed = false;
let signing = false;

function render() {
  $('report').textContent = JSON.stringify(report, null, 2);
}
function setStatus(text) {
  $('status').textContent = text;
}
function errorText(e) {
  if (typeof e === 'string') return e;
  if (e && typeof e.message === 'string') return e.message;
  try { return JSON.stringify(e); } catch { return String(e); }
}

function stopPolling() {
  if (pollTimer !== null) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}
window.addEventListener('pagehide', stopPolling);

function waitForTronWeb(timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = () => {
      const tw = window.tronWeb;
      if (tw && tw.ready && tw.defaultAddress && tw.defaultAddress.base58) {
        stopPolling();
        resolve(tw);
      } else if (Date.now() - started > timeoutMs) {
        stopPolling();
        resolve(null);
      }
    };
    stopPolling();
    pollTimer = setInterval(check, 200);
    check();
  });
}

function environment() {
  const ua = navigator.userAgent || '';
  const tw = window.tronWeb;
  const fn = (o, k) => !!o && typeof o[k] === 'function';
  return {
    imTokenVersionFromUA: (ua.match(/imToken\/([\d.]+)/i) || [])[1] || null,
    hasWindowImToken: !!window.imToken,
    hasWindowTronWeb: !!tw,
    hasWindowTron: !!window.tron,
    tronWebReady: !!(tw && tw.ready),
    methods: {
      'trx.sign': fn(tw && tw.trx, 'sign'),
      'trx.signMessageV2': fn(tw && tw.trx, 'signMessageV2'),
      'trx._signTypedData': fn(tw && tw.trx, '_signTypedData'),
      'trx.signTypedData': fn(tw && tw.trx, 'signTypedData'),
      'trx.sendRawTransaction': fn(tw && tw.trx, 'sendRawTransaction'),
      contract: fn(tw, 'contract'),
      'transactionBuilder.triggerConstantContract': fn(tw && tw.transactionBuilder, 'triggerConstantContract'),
      'fullNode.request': fn(tw && tw.fullNode, 'request'),
    },
  };
}

async function runReadOnly() {
  readOnlyPassed = false;
  updateButtons();
  setStatus('等待钱包注入 tronWeb（最多 10 秒）…');
  report.environment = environment();
  render();
  const tw = await waitForTronWeb(10000);
  report.environment = environment();
  const r = { address: null, addressEvm: null, genesisChainId: null, network: null, jsonRpcChainId: null, jsonRpcError: null, onChainDomainSeparator: null, domainSeparatorMatches: null, errors: [] };
  report.readOnly = r;
  if (!tw) {
    r.errors.push('tronWeb 未就绪或没有当前地址');
    setStatus('失败：钱包没有提供可用的 tronWeb。');
    render();
    return;
  }
  r.address = tw.defaultAddress.base58;
  try {
    r.addressEvm = tronHexToEvm(tw.address.toHex(r.address));
  } catch (e) {
    r.errors.push('address.toHex: ' + errorText(e));
  }
  try {
    const genesis = await tw.trx.getBlockByNumber(0);
    r.genesisChainId = chainIdFromGenesisBlockId(genesis && genesis.blockID);
    r.network = r.genesisChainId === MAINNET.chainId ? 'mainnet' : r.genesisChainId === NILE_CHAIN_ID ? 'nile' : 'unknown';
  } catch (e) {
    r.errors.push('getBlockByNumber(0): ' + errorText(e));
  }
  try {
    const res = await tw.fullNode.request('jsonrpc', { jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }, 'post');
    r.jsonRpcChainId = res && typeof res.result === 'string' ? Number(BigInt(res.result)) : null;
    if (r.jsonRpcChainId === null) r.jsonRpcError = 'no result field';
  } catch (e) {
    r.jsonRpcError = errorText(e);
  }
  if (r.network === 'mainnet') {
    try {
      const res = await tw.transactionBuilder.triggerConstantContract(MAINNET.permit2Base58, 'DOMAIN_SEPARATOR()', {}, [], r.address);
      const out = res && res.constant_result && res.constant_result[0];
      r.onChainDomainSeparator = typeof out === 'string' ? '0x' + out.toLowerCase() : null;
      r.domainSeparatorMatches = r.onChainDomainSeparator === MAINNET.domainSeparator;
    } catch (e) {
      r.errors.push('DOMAIN_SEPARATOR(): ' + errorText(e));
    }
  }
  readOnlyPassed = r.network === 'mainnet' && !!r.addressEvm && r.domainSeparatorMatches === true;
  setStatus(readOnlyPassed
    ? '只读检查通过：主网、地址可读、链上 Permit2 域分隔符一致。可以做 TIP-712 签名测试。'
    : '只读检查未全部通过，签名测试保持禁用。请复制报告。');
  render();
  updateButtons();
}

async function runSignature(method, addressFormat) {
  if (signing || !readOnlyPassed) return;
  const tw = window.tronWeb;
  const entry = { method, addressFormat, at: new Date().toISOString(), available: false, signature: null, verification: null, error: null };
  report.signatures.push(entry);
  if (!tw || !tw.trx || typeof tw.trx[method] !== 'function') {
    entry.error = '钱包未注入 trx.' + method;
    render();
    return;
  }
  entry.available = true;
  if (tw.defaultAddress.base58 !== report.readOnly.address) {
    entry.error = '当前地址与只读检查时不同，请重新运行只读检查';
    render();
    return;
  }
  const typedData = buildProbeTypedData(addressFormat);
  try {
    assertProbeIsUnusable(typedData, Math.floor(Date.now() / 1000));
  } catch (e) {
    entry.error = errorText(e);
    render();
    return;
  }
  signing = true;
  updateButtons();
  setStatus('请在 imToken 中查看签名内容：额度 0、spender 为 dead 地址、截止时间 1970 年。');
  try {
    const signature = await tw.trx[method](typedData.domain, typedData.types, typedData.message);
    entry.signature = typeof signature === 'string' ? signature : null;
    if (!entry.signature) entry.error = '钱包返回的不是字符串签名';
    else entry.verification = verifyProbeSignature(window.ethers, entry.signature, report.readOnly.addressEvm);
    setStatus(entry.verification && entry.verification.matchesOwner
      ? '签名可本地验证：恢复出的地址就是当前账户，哈希与 Permit2 一致。'
      : '签名未通过本地验证，请复制报告。');
  } catch (e) {
    entry.error = errorText(e);
    setStatus('钱包拒绝或报错：' + entry.error + '（不会自动重试）');
  } finally {
    signing = false;
    render();
    updateButtons();
  }
}

function updateButtons() {
  for (const id of ['sign-private-hex', 'sign-public-hex', 'sign-private-b58']) $(id).disabled = !readOnlyPassed || signing;
  $('readonly').disabled = signing;
}

$('readonly').addEventListener('click', () => { void runReadOnly(); });
$('sign-private-hex').addEventListener('click', () => { void runSignature('_signTypedData', 'hex'); });
$('sign-public-hex').addEventListener('click', () => { void runSignature('signTypedData', 'hex'); });
$('sign-private-b58').addEventListener('click', () => { void runSignature('_signTypedData', 'base58'); });
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
    setStatus('报告已复制。');
  } catch {
    setStatus('无法写入剪贴板，请长按报告区域手动复制。');
  }
});
render();
updateButtons();
