// imToken TRON DApp-browser probe for SyncAccount signature schemes. It never calls trx.sign,
// sendRawTransaction or contract().send(); the only wallet prompts are the unusable probes from the core.
import {
  NILE,
  assertExecuteProbeUnusable,
  chainIdFromGenesisBlockId,
  probeDigests,
  probeExecuteTypedData,
  probeHash,
  probeMessageTypedData,
  verifyProbeSignature,
} from './imtoken-account-probe-core.mjs';

const $ = (id) => document.getElementById(id);
const ethers = window.ethers;
const report = { startedAt: new Date().toISOString(), account: null, environment: null, readOnly: null, signatures: [] };
const SIGN_BUTTONS = ['typed-message', 'typed-execute-b58', 'typed-execute-hex', 'message-v2', 'message-v1'];
let ctx = null;
let pollTimer = null;
let ready = false;
let signing = false;

const render = () => { $('report').textContent = JSON.stringify(report, null, 2); };
const setStatus = (text) => { $('status').textContent = text; };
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
    platform: /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iOS/i.test(ua) ? 'iOS' : 'other',
    hasWindowImToken: !!window.imToken,
    hasWindowTronLink: !!window.tronLink,
    tronLinkIsImToken: !!(window.tronLink && window.tronLink.isImToken),
    hasWindowTronWeb: !!tw,
    tronWebReady: !!(tw && tw.ready),
    methods: Object.fromEntries(
      ['signTypedData', '_signTypedData', 'signMessageV2', 'signMessage', 'sign', 'multiSign', 'sendRawTransaction'].map((k) => ['trx.' + k, fn(tw && tw.trx, k)]),
    ),
  };
}

async function constantCall(tw, address, signature, parameters) {
  const res = await tw.transactionBuilder.triggerConstantContract(ctx.accountBase58, signature, {}, parameters, address);
  const out = res && res.constant_result && res.constant_result[0];
  return typeof out === 'string' ? '0x' + out.toLowerCase() : null;
}

async function runReadOnly() {
  ready = false;
  updateButtons();
  const r = { connectRequest: null, address: null, addressHex41: null, genesisChainId: null, network: null, onChainMessageDigest: null, messageDigestMatches: null, signerWeight: null, errors: [] };
  report.readOnly = r;
  report.environment = environment();
  render();
  if (window.tronLink && typeof window.tronLink.request === 'function') {
    setStatus('正在请求钱包授权本页…');
    try {
      const res = await window.tronLink.request({ method: 'tron_requestAccounts' });
      r.connectRequest = res && typeof res === 'object' ? { code: res.code ?? null, message: res.message ?? null } : res ?? null;
    } catch (e) {
      r.connectRequest = { error: errorText(e) };
    }
  }
  setStatus('等待钱包注入 tronWeb（最多 10 秒）…');
  const tw = await waitForTronWeb(10000);
  report.environment = environment();
  if (!tw) {
    r.errors.push('tronWeb 未就绪或没有当前地址');
    setStatus('失败：钱包没有提供可用的 tronWeb。请在 imToken 的 TRON 钱包里打开本页，或在装有 TronLink 的浏览器里解锁并授权本页。');
    render();
    return;
  }
  r.address = tw.defaultAddress.base58;
  try {
    r.addressHex41 = String(tw.address.toHex(r.address)).toLowerCase();
  } catch (e) {
    r.errors.push('address.toHex: ' + errorText(e));
  }
  try {
    const genesis = await tw.trx.getBlockByNumber(0);
    r.genesisChainId = chainIdFromGenesisBlockId(genesis && genesis.blockID);
    r.network = r.genesisChainId === NILE.chainId ? 'nile' : r.genesisChainId === 728126428 ? 'mainnet' : 'unknown';
  } catch (e) {
    r.errors.push('getBlockByNumber(0): ' + errorText(e));
  }
  if (r.network === 'nile') {
    try {
      r.onChainMessageDigest = await constantCall(tw, r.address, 'hashMessage(bytes32)', [{ type: 'bytes32', value: probeHash(ethers) }]);
      r.messageDigestMatches = r.onChainMessageDigest === probeDigests(ethers, ctx).messageDigest;
    } catch (e) {
      r.errors.push('hashMessage(bytes32): ' + errorText(e));
    }
    if (r.addressHex41) {
      try {
        const out = await constantCall(tw, r.address, 'signerWeight(bytes32)', [{ type: 'bytes32', value: ethers.zeroPadValue('0x' + r.addressHex41.slice(2), 32) }]);
        r.signerWeight = out === null ? null : BigInt(out).toString();
      } catch (e) {
        r.errors.push('signerWeight(bytes32): ' + errorText(e));
      }
    }
  }
  ready = !!r.addressHex41;
  const signer = r.signerWeight && r.signerWeight !== '0' ? `当前地址是该账户的签名人（权重 ${r.signerWeight}）。` : '当前地址不是该账户的签名人，签名只用于验证格式。';
  setStatus(!ready
    ? '只读检查失败，签名测试保持禁用。请复制报告。'
    : r.network === 'nile'
      ? `已连接 Nile。链上摘要${r.messageDigestMatches ? '与本地一致' : '与本地不一致'}。${signer}可以做签名测试。`
      : `钱包当前网络：${r.network ?? '未知'}（不是 Nile）。仍可做签名测试，验证在本地完成。`);
  render();
  updateButtons();
}

const PROBES = {
  'typed-message': { kind: 'typed-message', label: 'TIP-712 SyncAccountMessage', build: () => probeMessageTypedData(ethers, ctx, 'base58') },
  'typed-execute-b58': { kind: 'typed-execute', label: 'TIP-712 Execute（Base58）', build: () => probeExecuteTypedData(ethers, ctx, 'base58') },
  'typed-execute-hex': { kind: 'typed-execute', label: 'TIP-712 Execute（0x）', build: () => probeExecuteTypedData(ethers, ctx, 'hex') },
  'message-v2': { kind: 'tron-message', label: 'signMessageV2（32 字节）' },
  'message-v1': { kind: 'tron-message', label: 'signMessage（十六进制）' },
};

async function runSignature(id) {
  if (signing || !ready) return;
  const tw = window.tronWeb;
  const probe = PROBES[id];
  const entry = { probe: id, label: probe.label, method: null, at: new Date().toISOString(), signature: null, verification: null, error: null };
  report.signatures.push(entry);
  if (!tw || tw.defaultAddress.base58 !== report.readOnly.address) {
    entry.error = '当前地址与只读检查时不同，请重新运行只读检查';
    render();
    return;
  }
  let call;
  if (probe.build) {
    entry.method = typeof tw.trx.signTypedData === 'function' ? 'signTypedData' : typeof tw.trx._signTypedData === 'function' ? '_signTypedData' : null;
    const typed = probe.build();
    try {
      if (probe.kind === 'typed-execute') assertExecuteProbeUnusable(typed, Math.floor(Date.now() / 1000));
    } catch (e) {
      entry.error = errorText(e);
      render();
      return;
    }
    call = () => tw.trx[entry.method](typed.domain, typed.types, typed.message);
  } else if (id === 'message-v2') {
    entry.method = typeof tw.trx.signMessageV2 === 'function' ? 'signMessageV2' : null;
    call = () => tw.trx.signMessageV2(ethers.getBytes(probeDigests(ethers, ctx).messageDigest));
  } else {
    entry.method = typeof tw.trx.signMessage === 'function' ? 'signMessage' : null;
    call = () => tw.trx.signMessage(probeDigests(ethers, ctx).messageDigest);
  }
  if (!entry.method) {
    entry.error = '钱包未注入对应的签名方法';
    render();
    return;
  }
  signing = true;
  updateButtons();
  setStatus(`请在钱包中查看签名内容（${probe.label}），并记下钱包如何展示。`);
  try {
    const signature = await call();
    entry.signature = typeof signature === 'string' ? signature : null;
    if (!entry.signature) entry.error = '钱包返回的不是字符串签名';
    else entry.verification = verifyProbeSignature(ethers, { kind: probe.kind, signature: entry.signature, ownerHex41: report.readOnly.addressHex41, ctx });
    setStatus(entry.verification && entry.verification.matchesOwner
      ? `${probe.label}：签名可用（恢复出当前地址，SyncAccount 按 ${entry.verification.scheme} 方案会接受）。`
      : `${probe.label}：签名未通过本地验证，请复制报告。`);
  } catch (e) {
    entry.error = errorText(e);
    setStatus(`${probe.label}：钱包拒绝或报错：${entry.error}（不会自动重试）`);
  } finally {
    signing = false;
    render();
    updateButtons();
  }
}

function updateButtons() {
  for (const id of SIGN_BUTTONS) $(id).disabled = !ready || signing || !ctx;
  $('readonly').disabled = signing || !ctx;
}

$('readonly').addEventListener('click', () => { void runReadOnly(); });
for (const id of SIGN_BUTTONS) $(id).addEventListener('click', () => { void runSignature(id); });
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
    setStatus('报告已复制。');
  } catch {
    setStatus('无法写入剪贴板，请长按报告区域手动复制。');
  }
});

(async () => {
  try {
    const cfg = await (await fetch('/config.json')).json();
    ctx = { chainId: cfg.chainId, accountHex41: cfg.accountHex41, accountBase58: cfg.accountBase58 };
    report.account = { ...ctx, digests: probeDigests(ethers, ctx) };
    $('account').textContent = `探测账户：${cfg.accountBase58}（Nile，chainId ${cfg.chainId}）`;
  } catch (e) {
    setStatus('读取配置失败：' + errorText(e));
  }
  render();
  updateButtons();
})();
