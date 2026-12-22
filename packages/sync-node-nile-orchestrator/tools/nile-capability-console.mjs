import { inspectWallet } from '/src/wallet/inspect.mjs';
import { CapabilityRegistry } from '/src/wallet/registry.mjs';
import { subscribeWalletEvents } from '/src/wallet/events.mjs';
import { readTronWebNetwork } from '/src/wallet/network.mjs';
import {
  flowPlan, runReadChecks, buildPreviews, requestUserAction, applyResults, surfaceResults, createEventVerifier, toHexAddress,
  consoleMessage, consoleTypedData, SIGNING_CHANNELS, createSigningChannel, signingResult,
} from '/src/wallet/capability-flow.mjs';
import { FIXED_EVIDENCE_IDS, FixedEvidenceOrchestrator } from '/src/wallet/fixed-evidence-flow.mjs';
import { TronLinkAdapter } from '/vendor/tronlink-adapter.mjs';

// Capability console: one row per catalog capability, each bound to its request flow.
// Broadcast rows have no button. Every wallet prompt comes from an explicit click; results are written only when observed.
const STATUS_TEXT = { detected:'已探测', declared:'仅声明', verified:'已验证', failed:'失败', missing:'缺失', 'absent-layer':'层不存在', accessor:'访问器', unknown:'未记录' };
const tronWebOf = w => w?.tronWeb || w?.provider?.tronWeb || null;
const hexNonce = win => Array.from(win.crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

export function createCapabilityConsole({ doc, win, api }) {
  const $ = id => doc.getElementById(id);
  const registry = new CapabilityRegistry();
  const evidence = new FixedEvidenceOrchestrator();
  const events = createEventVerifier({ registry });
  const plan = flowPlan();
  let wallet = null, adapter = null, key = null, account = null, network = null, unsubscribe = null, controller = null;
  const log = [], previews = [];
  let connectionRecord = null, pendingConnect = null;

  const say = text => { $('cap-message').textContent = text; };
  const record = entries => { log.push(...entries); $('cap-log').textContent = log.slice(-60).map(e => `${new Date(e.at).toISOString()} ${e.id} ${e.outcome}${e.applied ? '' : '（未写入）'}：${e.evidence}`).join('\n'); };
  const tronWeb = () => tronWebOf(wallet);

  function inspect() {
    if (!wallet) return;
    const report = inspectWallet({ info:wallet.info, provider:wallet.provider, tronWeb:tronWeb(), adapter, source:wallet.source });
    const typed = $('cap-wallet-version').value.trim();
    if (typed && !/^\d+(\.\d+){0,3}$/.test(typed)) throw Error('钱包版本格式应为 4.11.2 这类数字（取自 chrome://extensions）');
    if (typed) report.wallet.version = typed;
    key = registry.record(report, { network:network?.network ?? 'unknown' });
    events.setKey(key);
    render();
  }

  function apply(results) { record(applyResults(registry, key, results.flatMap(surfaceResults))); render(); }

  function render() {
    const body = $('cap-rows'); body.replaceChildren();
    for (const row of plan) {
      const tr = doc.createElement('tr');
      const entry = key ? registry.get(key)?.capabilities[row.id] : null;
      const status = key ? registry.status(key, row.id) : 'unknown';
      const cells = [row.id, row.policy, row.trigger + (row.note ? `；${row.note}` : ''), STATUS_TEXT[status] ?? status, entry?.evidence ?? ''];
      for (const [i, text] of cells.entries()) {
        const td = doc.createElement('td'); td.textContent = text; if (i === 3) td.className = status; tr.append(td);
      }
      const action = doc.createElement('td');
      if (row.mode === 'user-action' || row.id === 'adapter.connect') {
        const b = doc.createElement('button');
        b.textContent = FIXED_EVIDENCE_IDS.includes(row.id) ? '编排' : '请求';
        b.disabled = !key;
        b.onclick = () => guarded(b, () => userAction(row.id));
        action.append(b);
      } else if (row.mode === 'broadcast-disabled') action.textContent = '固定关闭';
      tr.append(action); body.append(tr);
    }
    $('cap-key').textContent = key ? `${key}；账户 ${account ?? '未连接'}` : '尚未连接';
  }

  async function guarded(button, fn) {
    button.disabled = true;
    try { await fn(); } catch (e) { say(String(e?.message ?? e)); } finally { button.disabled = !key; render(); }
  }

  const describe = (id, nonce) => {
    if (/signMessage/.test(id)) return `签名以下消息（不授予任何权限、不会广播）：\n\n${consoleMessage(account, nonce)}`;
    if (/signTypedData/.test(id)) return `签名以下 TIP-712 数据（不授予任何权限、不会广播）：\n\n${JSON.stringify(consoleTypedData(account, nonce), null, 2)}`;
    if (/multiSign/.test(id)) return `用 active 权限对一笔 1 SUN 的 TRX 转账预览（收款 ${$('cap-recipient').value.trim()}）做 multiSign。签名由本地服务恢复签名者，并连同交易原文完整保存到 cache/signatures/（git 忽略），不会广播。`;
    if (id === 'rpc.wallet_watchAsset') return '请求 TronLink 把固定 Nile USDT（TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf）加入资产列表。';
    if (/switch/i.test(id)) return '请求切换到 Nile（0xcd8690dc）；随后重新读取创世块核验。';
    if (id === 'adapter.connect') return '通过 TronLinkAdapter 连接当前钱包。';
    if (id === 'adapter.disconnect') return '断开 TronLinkAdapter 会话（不影响注入 provider 的授权）。';
    return `请求 ${id}`;
  };

  async function userAction(id) {
    if (FIXED_EVIDENCE_IDS.includes(id)) return prepareEvidence(id);
    const nonce = hexNonce(win);
    const stored = /sign/i.test(id) ? '\n签名结果会完整保存到本地 cache/signatures/，并与服务端固定账户比对。' : '';
    if (!win.confirm(`${describe(id, nonce)}${stored}\n\n确认后将弹出钱包请求；拒绝不会自动重试。`)) return say('已取消，未请求钱包。');
    say(`等待钱包处理 ${id}…`);
    const result = await requestUserAction(id, {
      provider:wallet.provider, tronWeb:tronWeb(), adapter, account, nonce, recipient:$('cap-recipient').value.trim(),
      verify:body => api('verify-signature', body), readNetwork:() => readTronWebNetwork(tronWeb()), signal:controller.signal,
    });
    if (id.startsWith('adapter.')) inspect();
    apply([result]);
    say(`${id}：${result.outcome}`);
  }

  async function prepareEvidence(id) {
    const nonce = hexNonce(win);
    const view = await evidence.prepare(id, { account, nonce, tronWeb:tronWeb(), recipient:$('cap-recipient').value.trim() });
    $('cap-evidence').textContent = `${id}\n确认串：${view.confirmation}\n\n${view.display}`;
    $('cap-evidence-confirm').value = '';
    $('cap-evidence-id').value = id;
    $('cap-evidence-commit').disabled = false;
    say(`已生成 ${id} 的固定内容。输入上方确认串后才会请求钱包一次。`);
  }

  async function commitEvidence() {
    const id = $('cap-evidence-id').value;
    if (!FIXED_EVIDENCE_IDS.includes(id)) throw Error('请先点某一行的「编排」');
    const result = await evidence.commit(id, $('cap-evidence-confirm').value.trim(), {
      provider:wallet.provider, tronWeb:tronWeb(), adapter, account, recipient:$('cap-recipient').value.trim(),
      verify:body => api('verify-signature', body), readNetwork:() => readTronWebNetwork(tronWeb()), signal:controller.signal,
    });
    if (id.startsWith('adapter.')) inspect();
    apply([result]);
    $('cap-evidence-commit').disabled = true;
    say(`${id}：${result.outcome}。证据编排不会广播。`);
  }

  async function runReads() {
    say('正在执行只读检查…');
    const results = await runReadChecks({ tronWeb:tronWeb(), adapter, account, signal:controller.signal });
    apply(results);
    say(`只读检查完成：${results.filter(r => r.outcome === 'verified').length} 项验证，${results.filter(r => r.outcome === 'error').length} 项报错（不写入失败）。`);
  }

  async function runBuilds() {
    const results = await buildPreviews({ tronWeb:tronWeb(), account, signal:controller.signal, params:{
      confirmed:$('cap-build-confirm').checked, recipient:$('cap-recipient').value.trim(), trxAmountSun:$('cap-trx').value.trim(),
      usdtAmount:$('cap-usdt').value.trim(), resourceAmountSun:$('cap-resource-amount').value.trim(), resource:$('cap-resource').value, feeLimitSun:$('cap-fee-limit').value.trim(),
    } });
    previews.splice(0, previews.length, ...results.map(r => ({ id:r.id, outcome:r.outcome, evidence:r.evidence, preview:r.data?.preview ?? null })));
    $('cap-previews').textContent = JSON.stringify(previews, null, 2);
    apply(results.map(({ data, ...r }) => r));
    say(`构造完成：${results.filter(r => r.outcome === 'verified').length}/${results.length} 项生成未签名预览；没有签名或广播。`);
  }

  async function exportJson() {
    const state = await api('state');
    const blob = new win.Blob([JSON.stringify({
      schema:1, kind:'syncnode-capability-flow', exportedAt:new Date().toISOString(), broadcastEnabled:state.broadcastEnabled,
      registry:registry.toJSON(), network, connectionRecord, plan, log, previews,
    }, null, 2)], { type:'application/json' });
    const a = doc.createElement('a'); a.href = win.URL.createObjectURL(blob); a.download = 'syncnode-capability-flow.json'; a.click(); win.URL.revokeObjectURL(a.href);
  }

  function detach() {
    controller?.abort(); controller = null;
    unsubscribe?.(); unsubscribe = null;
    wallet = null; adapter = null; account = null; key = null; network = null; render();
  }

  // Subscribes before connecting so connect/accountsChanged events are captured.
  function attach(candidate) {
    detach();
    wallet = candidate; controller = new AbortController();
    adapter = new TronLinkAdapter({ openUrlWhenWalletNotFound:false, openTronLinkAppOnMobile:false, openAppWithDeeplink:false, checkTimeout:3000 });
    const isLegacy = candidate.source === 'window.tronLink';
    unsubscribe = subscribeWalletEvents({ provider:isLegacy ? null : candidate.provider, adapter, window:win }, e => events.observe(e));
  }

  async function connect() {
    if (wallet.source === 'window.tronLink') { await wallet.provider.request({ method:'tron_requestAccounts' }); return; }
    const result = await requestUserAction('rpc.eth_requestAccounts', { provider:wallet.provider, signal:controller.signal });
    connectionRecord = { uuid:wallet.info.uuid, source:wallet.source, at:new Date().toISOString(), outcome:result.outcome, evidence:result.evidence };
    if (result.outcome !== 'verified') throw Error(`连接未完成：${result.evidence}`);
    pendingConnect = result;
  }

  async function afterConnect(context) {
    account = toHexAddress(tronWeb(), context.account);
    if (!account) throw Error('钱包返回的账户不是有效 TRON 地址');
    network = await readTronWebNetwork(tronWeb());
    inspect();
    if (pendingConnect) { apply([pendingConnect]); pendingConnect = null; }
    await runReads();
  }

  // Called with the /api/signed response of the reviewed preview flow.
  function recordSignature(kind, accepted) {
    const result = signingResult(kind, accepted);
    apply([result]);
    return result;
  }

  function signingWallet(kind, providerSigner) {
    return createSigningChannel(kind, { providerSigner, adapter, tronWeb:tronWeb() });
  }

  // Records an attempt that failed before the server accepted it (declined, account/network change); never retried.
  function recordSigningError(kind, error) {
    const id = SIGNING_CHANNELS[kind]?.capability;
    if (id) record(applyResults(registry, key, [{ id, outcome:'error', evidence:String(error?.message ?? error).slice(0, 300) }]));
  }

  const bind = (id, fn) => { $(id).onclick = () => guarded($(id), async () => { if (!key) throw Error('请先连接钱包'); await fn(); }); };
  bind('cap-reads', runReads);
  bind('cap-build', runBuilds);
  bind('cap-evidence-commit', commitEvidence);
  bind('cap-reinspect', async () => { inspect(); say('已按当前版本号重新记录探测结果；已有验证证据保留。'); });
  $('cap-export').onclick = () => exportJson().catch(e => say(String(e?.message ?? e)));
  win.addEventListener('pagehide', detach);
  render();
  return { attach, connect, afterConnect, recordSignature, recordSigningError, signingWallet, tronWeb, adapterConnected:() => adapter?.connected === true, detach };
}
