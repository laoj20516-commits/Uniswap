// Browser side of the Nile contract-multisig page. Each pending transaction is re-encoded locally from
// the manifest and ABIs; for confirm / execute / revoke the proposal is read through the wallet's own
// node and matched byte for byte against the expected Timelock calls, a Timelock cancel, an owner
// replacement or a canonical transfer before TronLink signs.
import { MSIG_FIRST_MODE, NILE, appendsOneSignature, chainIdFromGenesisBlockId, governanceCalldata } from '/gov-core.mjs';
import {
  CANCEL_ACTION,
  REPLACE_OWNER_ACTION,
  TRANSFER_ACTION,
  TRANSFER_TOKENS,
  cancelProposal,
  checkSignerTx,
  formatAmount,
  identifyProposal,
  msigActions,
  multisigCalldata,
  multisigOperation,
  ownerChangeProblems,
  parseAmount,
  replaceOwnerProposal,
  transferProposal,
} from '/msig-core.mjs';

const ethers = globalThis.ethers;
const $ = (id) => document.getElementById(id);
const tokens = TRANSFER_TOKENS.nile;
const ACTION_TEXT = {
  create: 'create：经 Factory 为节点所有者创建节点 1（CREATE2，DataNode）',
  'upgrade-v2': 'upgrade-v2：批准并把节点 1 升级到 SyncEngineV2',
  'upgrade-v3': 'upgrade-v3：批准并把节点 1 升级到 SyncEngineV3',
  'create-node-2': 'create-node-2：经 Factory 为节点所有者创建第 2 个节点（CREATE2）',
};
const state = { cfg: null, address: null, signer: null, pending: null, checked: null, busy: false, lastTransfer: null, lastCancel: null, lastReplace: null, summary: '' };
let walletTimer = null;
let receiptTimer = null;

function clearTimer(id) {
  if (id !== null) {
    clearInterval(id);
    clearTimeout(id);
  }
  return null;
}
window.addEventListener('pagehide', () => {
  walletTimer = clearTimer(walletTimer);
  receiptTimer = clearTimer(receiptTimer);
});

const errorText = (e) => (typeof e === 'string' ? e : e?.message ?? JSON.stringify(e));
function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').className = isError ? 'error' : '';
}
async function getJson(url, init) {
  const r = await fetch(url, init);
  const body = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw Error(body.error ?? `HTTP ${r.status}`);
  return body;
}
const postJson = (url, body) => getJson(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
const utc = (ms) => new Date(ms).toISOString();
const manifest = () => {
  const m = state.cfg?.manifest;
  if (!m?.hex41?.multisig) throw Error('部署清单里还没有多签合约；部署多签后刷新本页');
  return m;
};

function updateButtons() {
  const idle = !state.busy;
  const p = state.pending;
  const ready = idle && !!state.signer && !!state.cfg?.manifest?.hex41?.multisig && !p;
  $('connect').disabled = !idle;
  $('refresh').disabled = !idle;
  for (const id of ['build-submit', 'build-transfer', 'build-cancel', 'build-replace', 'build-confirm', 'build-execute', 'build-revoke']) $(id).disabled = !ready;
  const canSign = p?.kind === 'multisig' && !p.broadcast && p.approved.length === 0 && p.requiredSigner === state.address && state.checked === p.tx.txID;
  $('reviewed').disabled = !idle || !canSign;
  $('sign').disabled = $('reviewed').disabled || !$('reviewed').checked;
  $('broadcast').disabled = !idle || !state.cfg?.broadcastEnabled || !p?.weight?.enough || !!p?.broadcast;
  $('receipt').disabled = !idle || !p?.broadcast;
  $('discard').disabled = !idle || !p || !!p.broadcast;
}
async function withBusy(fn) {
  if (state.busy) return;
  state.busy = true;
  updateButtons();
  try {
    await fn();
  } catch (e) {
    setStatus(errorText(e), true);
  } finally {
    state.busy = false;
    updateButtons();
  }
}

function waitForTronWeb(timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = () => {
      const tw = window.tronWeb;
      if (tw && tw.ready && tw.defaultAddress?.base58) {
        walletTimer = clearTimer(walletTimer);
        resolve(tw);
      } else if (Date.now() - started > timeoutMs) {
        walletTimer = clearTimer(walletTimer);
        resolve(null);
      }
    };
    walletTimer = clearTimer(walletTimer);
    walletTimer = setInterval(check, 200);
    check();
  });
}

// Catches an account or network switch in TronLink between steps.
async function wallet() {
  const tw = window.tronWeb;
  if (!tw || tw.defaultAddress?.base58 !== state.address) throw Error('TronLink 当前地址已变化，请重新连接');
  const genesis = await tw.trx.getBlockByNumber(0);
  if (chainIdFromGenesisBlockId(genesis?.blockID) !== NILE.chainId) throw Error('TronLink 已不在 Nile 网络');
  return tw;
}

async function connect() {
  state.address = null;
  state.signer = null;
  if (window.tronLink && typeof window.tronLink.request === 'function') {
    const r = await window.tronLink.request({ method: 'tron_requestAccounts' });
    if (r && r.code && r.code !== 200) throw Error('TronLink 未授权本页：' + (r.message ?? r.code));
  }
  const tw = await waitForTronWeb(10000);
  if (!tw) throw Error('TronLink 未就绪：请解锁 TronLink 并切换到 Nile');
  const genesis = await tw.trx.getBlockByNumber(0);
  const chainId = chainIdFromGenesisBlockId(genesis?.blockID);
  if (chainId !== NILE.chainId) throw Error(`TronLink 当前网络不是 Nile（genesis chainId ${chainId}）`);
  const address = tw.defaultAddress.base58;
  const signer = (state.cfg.config.multisigOwners ?? state.cfg.config.signers).find((s) => s.base58 === address);
  $('wallet').textContent = JSON.stringify({ network: 'Nile', address, role: signer ? signerName(address) : '不是当前多签签名人', trx: Number(await tw.trx.getBalance(address)) / 1e6 }, null, 2);
  if (!signer) throw Error('合约多签只接受配置中 multisigOwners 列出的当前签名人，请在 TronLink 切换后重新连接');
  state.address = address;
  state.signer = signer;
  setStatus(`已连接：${signerName(address)}。`);
  await refresh();
}

/** A/B/C for the deployment-time signers; anyone added later by an owner replacement is a new signer. */
function signerName(base58) {
  const i = state.cfg.config.signers.findIndex((s) => s.base58 === base58);
  return i >= 0 ? '签名人 ' + 'ABC'[i] : '新签名人 ' + base58;
}

const toBase58 = (hex41) => window.tronWeb.address.fromHex(hex41);
const toHex41 = (base58) => window.tronWeb.address.toHex(base58).toLowerCase();
const transferText = (t) => `转出 ${formatAmount(t.amount, t.decimals)} ${t.symbol} → ${toBase58(t.recipientHex41)}`;
const cancelText = (c) => `取消 Timelock 操作 ${c.action ?? '（本部署未知的操作）'} ${c.operationId}`;
const ownerChangeText = (o) => `更换签名人 ${toBase58(o.oldOwnerHex41)} → ${toBase58(o.newOwnerHex41)}`;
const EPOCH_NOTE = '执行后多签进入新纪元，其他未执行提案已有的确认全部作废';
function matchText(match) {
  if (!match) return '未识别的提案';
  if (match.kind === 'transfer') return transferText(match.transfer);
  if (match.kind === 'cancel') return cancelText(match.cancel);
  if (match.kind === 'ownerChange') return `${ownerChangeText(match.ownerChange)}（${EPOCH_NOTE}）`;
  return `${match.action}/${match.phase}`;
}

function renderPending() {
  const p = state.pending;
  $('pending-summary').textContent = p ? state.summary : '';
  if (!p) {
    $('pending').textContent = '（无）';
    return;
  }
  $('pending').textContent = JSON.stringify({
    label: p.label,
    signer: p.requiredSigner,
    txID: p.tx.txID,
    transfer: p.transfer ? { asset: p.transfer.asset, recipient: p.transfer.recipient, amount: p.transfer.amountText } : undefined,
    cancel: p.cancel ? { operation: p.cancel.action ?? '本部署未知的操作', operationId: p.cancel.operationId } : undefined,
    ownerChange: p.ownerChange ? { replaced: p.ownerChange.oldOwner, newSigner: p.ownerChange.newOwner } : undefined,
    warnings: p.warnings?.length ? p.warnings : undefined,
    calls: p.calls,
    operationId: p.operationId,
    simulatedEnergy: p.simulatedEnergy,
    signed: p.approved.length > 0,
    expiresUtc: utc(p.expiration),
    broadcast: p.broadcast,
    localCheck: state.checked === p.tx.txID ? 'PASS（本地重新编码一致）' : p.requiredSigner === state.address ? '尚未通过' : '这笔交易属于另一个签名人',
  }, null, 2);
}

/** Reads a proposal through the wallet's node (not the project server). */
async function readProposal(tw, m, id) {
  const S = new ethers.Interface(state.cfg.abis.SyncNodeMultisig);
  const r = await tw.transactionBuilder.triggerConstantContract(m.base58.multisig, 'getProposal(uint256)', { rawParameter: ethers.AbiCoder.defaultAbiCoder().encode(['uint256'], [id]).slice(2) }, [], state.address);
  if (!r?.result?.result || !r.constant_result?.[0]) throw Error(`钱包节点读取提案 #${id} 失败`);
  const [target, value, data, executed] = S.decodeFunctionResult('getProposal', '0x' + r.constant_result[0]);
  return { target, value, data, executed };
}

/** Reads the multisig's current owners (hex41) through the wallet's node. */
async function readOwners(tw, m) {
  const S = new ethers.Interface(state.cfg.abis.SyncNodeMultisig);
  const r = await tw.transactionBuilder.triggerConstantContract(m.base58.multisig, 'getOwners()', {}, [], state.address);
  if (!r?.result?.result || !r.constant_result?.[0]) throw Error('钱包节点读取多签签名人失败');
  return [...S.decodeFunctionResult('getOwners', '0x' + r.constant_result[0])[0]].map((a) => '41' + a.slice(2).toLowerCase());
}

async function ownerChangeCheck(m, ownerChange, problems) {
  const owners = await readOwners(await wallet(), m);
  for (const x of ownerChangeProblems(ownerChange, owners)) problems.push('链上签名人（经钱包节点读取）：' + x);
}

/** Re-derives the pending transaction locally; sets state.checked only when every check passes. */
async function checkPending() {
  state.checked = null;
  const p = state.pending;
  if (!p || p.kind !== 'multisig' || p.requiredSigner !== state.address) return;
  const m = manifest();
  const abis = state.cfg.abis;
  const delay = m.timelockDelaySeconds;
  let data;
  const problems = [];
  const sameTransfer = (a, b) => !!a && !!b && a.asset === b.asset && a.recipientHex41 === b.recipientHex41 && String(a.amount) === String(b.amount);
  state.summary = '';
  const sameOwnerChange = (a, b) => !!a && !!b && a.oldOwnerHex41 === b.oldOwnerHex41 && a.newOwnerHex41 === b.newOwnerHex41;
  if (p.step === 'submit' && p.action === CANCEL_ACTION) {
    const proposal = cancelProposal(ethers, { manifest: m, abis, operationId: p.cancel?.operationId });
    if (state.lastCancel && proposal.cancel.operationId !== state.lastCancel) problems.push('服务端构建的取消提案与你在页面选择 / 输入的操作 ID 不一致');
    if (proposal.cancel.action !== (p.cancel?.action ?? null)) problems.push('服务端描述的操作名称与本地计算不一致');
    data = multisigCalldata(ethers, { abis, step: 'submit', targetHex41: proposal.target, value: proposal.value, data: proposal.data });
    state.summary = `提交取消提案：${cancelText(proposal.cancel)}`;
  } else if (p.step === 'submit' && p.action === REPLACE_OWNER_ACTION) {
    const o = p.ownerChange;
    const proposal = replaceOwnerProposal(ethers, { manifest: m, abis, oldOwnerHex41: o?.oldOwnerHex41, newOwnerHex41: o?.newOwnerHex41 });
    if (state.lastReplace && !sameOwnerChange(proposal.ownerChange, state.lastReplace)) problems.push('服务端构建的更换提案与你在页面选择 / 输入的旧 / 新签名人不一致');
    await ownerChangeCheck(m, proposal.ownerChange, problems);
    data = multisigCalldata(ethers, { abis, step: 'submit', targetHex41: proposal.target, value: proposal.value, data: proposal.data });
    state.summary = `提交更换签名人提案：${ownerChangeText(proposal.ownerChange)}（${EPOCH_NOTE}）`;
  } else if (p.step === 'submit' && p.action === TRANSFER_ACTION) {
    const t = p.transfer;
    const proposal = transferProposal(ethers, { manifest: m, asset: t.asset, recipientHex41: t.recipientHex41, amount: BigInt(t.amount), tokens });
    if (state.lastTransfer && !sameTransfer(proposal.transfer, state.lastTransfer)) problems.push('服务端构建的转账与你在页面输入的资产 / 收款地址 / 金额不一致');
    data = multisigCalldata(ethers, { abis, step: 'submit', targetHex41: proposal.target, value: proposal.value, data: proposal.data });
    state.summary = `提交转账提案：${transferText(proposal.transfer)}`;
  } else if (p.step === 'submit') {
    const op = multisigOperation(ethers, { manifest: m, action: p.action, abis });
    if (op.id !== p.operationId) problems.push('操作 ID 与本地计算不一致');
    data = multisigCalldata(ethers, { abis, step: 'submit', targetHex41: m.hex41.timelock, data: governanceCalldata(ethers, { abis, op, phase: p.phase, delay }) });
    state.summary = `提交治理提案：${p.action}/${p.phase}`;
  } else {
    const proposal = await readProposal(await wallet(), m, p.proposalId);
    const match = identifyProposal(ethers, proposal, { manifest: m, abis, delay, tokens });
    if (proposal.executed) problems.push(`提案 #${p.proposalId} 已执行`);
    if (p.step !== 'revoke') {
      if (!match) problems.push(`提案 #${p.proposalId} 的内容不是预期的 Timelock 调用、取消、更换签名人或标准转账`);
      else {
        let same;
        if (match.kind === 'transfer') same = sameTransfer(match.transfer, p.transfer);
        else if (match.kind === 'cancel') same = match.cancel.operationId === p.cancel?.operationId;
        else if (match.kind === 'ownerChange') same = sameOwnerChange(match.ownerChange, p.ownerChange);
        else same = match.action === p.action && match.phase === p.phase && match.operationId === p.operationId;
        if (!same) problems.push('服务端描述的提案内容与链上不一致');
        if (match.kind === 'ownerChange') await ownerChangeCheck(m, match.ownerChange, problems);
      }
    }
    state.summary = `${{ confirm: '确认', execute: '执行', revoke: '撤销我的确认' }[p.step]} 提案 #${p.proposalId}（链上内容，经钱包节点读取）：${matchText(match)}`;
    data = multisigCalldata(ethers, { abis, step: p.step, proposalId: p.proposalId });
  }
  problems.push(...checkSignerTx(ethers, p.tx, { signerHex41: state.signer.hex41, multisigHex41: m.hex41.multisig, data, feeLimit: state.cfg.feeLimit, nowMs: Date.now(), windowMs: state.cfg.signingWindowMs }));
  if (problems.length) throw Error('待签交易未通过本地核对，不要签名：\n' + problems.join('\n'));
  state.checked = p.tx.txID;
}

async function loadPending(pending) {
  state.pending = pending;
  state.summary = '';
  $('reviewed').checked = false;
  try {
    if (pending && !(pending.approved.length > 0)) await checkPending();
  } finally {
    renderPending();
  }
}

async function refresh() {
  const s = await getJson('/state');
  const ms = s.multisig;
  const view = ms
    ? {
        chainTimeUtc: s.chainTimeUtc,
        multisig: {
          address: ms.address, owners: ms.owners, expectedOwners: ms.expectedOwners, threshold: ms.threshold, epoch: ms.epoch, configOk: ms.configOk,
          ...(ms.configOk === false ? { configNote: '链上签名人 / 门限与配置不一致，服务停止构建。若刚执行了更换签名人：核对链上签名人后，由你把配置的 multisigOwners 改成链上地址并重启服务' } : {}),
          timelockRolesMigrated: ms.migrated, roles: ms.roles,
        },
        funds: { depositAddress: ms.address, balances: ms.balances, deposit: '充值：从任意 Nile 钱包直接转 TRX 或列出的代币到 depositAddress；转出必须走转账提案（2/3）' },
        ...(s.mode === MSIG_FIRST_MODE ? {} : { migration: s.actions?.['migrate-multisig'] }),
        actions: Object.fromEntries(Object.entries(ms.actions).map(([k, v]) => [k, `${v.state}${v.etaUtc ? '，ETA ' + v.etaUtc : ''}`])),
        proposals: ms.proposals.map((p) => ({
          id: p.id,
          content: proposalText(p),
          confirmations: `${p.confirmations}/${ms.threshold}`,
          confirmedBy: p.confirmedBy,
          executed: p.executed,
        })),
        node1: s.spender,
        node2: ms.spender2,
      }
    : {
        chainTimeUtc: s.chainTimeUtc,
        multisig: s.mode === MSIG_FIRST_MODE ? '尚未部署（node scripts/nile-deploy.mjs --execute --config <msig-first 配置>）' : '尚未部署（node scripts/nile-deploy-multisig.mjs --execute）',
        actions: s.actions,
      };
  $('state').textContent = JSON.stringify(view, null, 2);
  fillSelect('cancel-op', ms ? Object.entries(ms.actions).filter(([, v]) => v.state === 'Waiting' || v.state === 'Ready').map(([k, v]) => [v.operationId, `${k}（${v.state}）${v.operationId}`]) : [], '（没有本部署已知的排队操作）');
  fillSelect('old-owner', ms ? ms.owners.map((o) => [o, `${signerName(o)}${signerName(o).endsWith(o) ? '' : ' ' + o}`]) : [], '（多签未部署）');
  await loadPending(s.pending);
}

function proposalText(p) {
  if (!p.recognised) return '未识别（不能经本页确认或执行）';
  if (p.transfer) return `转出 ${p.transfer.amountText} ${p.transfer.symbol} → ${p.transfer.recipient}`;
  if (p.cancel) return `取消 Timelock 操作 ${p.cancel.action ?? '（本部署未知的操作）'} ${p.cancel.operationId}`;
  if (p.ownerChange) return `更换签名人 ${p.ownerChange.oldOwner} → ${p.ownerChange.newOwner}`;
  return `${p.action}/${p.phase}`;
}

function fillSelect(id, entries, emptyText) {
  const el = $(id);
  const keep = el.value;
  el.replaceChildren(...(entries.length ? entries : [['', emptyText]]).map(([value, text]) => new Option(text, value)));
  if (entries.some(([value]) => value === keep)) el.value = keep;
}

const builtStatus = () => `已构建 ${state.pending.label}，本地核对通过。勾选确认后签名；TronLink 会显示“触发智能合约”。交易 30 分钟内有效。`;

function resetLocks() {
  state.lastTransfer = null;
  state.lastCancel = null;
  state.lastReplace = null;
}

async function buildCancel() {
  await wallet();
  resetLocks();
  const operationId = ($('cancel-id').value.trim() || $('cancel-op').value).toLowerCase();
  if (!operationId) throw Error('请选择或填写要取消的操作 ID');
  // Locks what the user picked; the server-built transaction must cancel exactly this id.
  state.lastCancel = cancelProposal(ethers, { manifest: manifest(), abis: state.cfg.abis, operationId }).cancel.operationId;
  await loadPending(await postJson('/build-multisig', { signer: state.address, step: 'submit', action: CANCEL_ACTION, operationId }));
  setStatus(builtStatus());
}

async function buildReplace() {
  const tw = await wallet();
  resetLocks();
  const oldOwner = $('old-owner').value;
  const newOwner = $('new-owner').value.trim();
  if (!tw.isAddress(oldOwner)) throw Error('请选择要被替换的签名人');
  if (!tw.isAddress(newOwner)) throw Error('新签名人地址不是有效的 TRON 地址');
  state.lastReplace = replaceOwnerProposal(ethers, { manifest: manifest(), abis: state.cfg.abis, oldOwnerHex41: toHex41(oldOwner), newOwnerHex41: toHex41(newOwner) }).ownerChange;
  await loadPending(await postJson('/build-multisig', { signer: state.address, step: 'submit', action: REPLACE_OWNER_ACTION, ownerChange: { oldOwner, newOwner } }));
  setStatus(builtStatus() + (state.pending.warnings?.length ? '\n注意：' + state.pending.warnings.join('；') : ''));
}

async function build(step) {
  await wallet();
  resetLocks();
  const body = { signer: state.address, step };
  if (step === 'submit') Object.assign(body, { action: $('action').value, phase: $('phase').value });
  else body.proposalId = Number($('proposal-id').value);
  await loadPending(await postJson('/build-multisig', body));
  setStatus(builtStatus() + (state.pending.warnings?.length ? '\n注意：' + state.pending.warnings.join('；') : ''));
}

async function buildTransfer() {
  const tw = await wallet();
  resetLocks();
  const asset = $('asset').value;
  const decimals = asset === 'TRX' ? 6 : tokens.find((t) => t.symbol === asset).decimals;
  const recipient = $('recipient').value.trim();
  if (!tw.isAddress(recipient)) throw Error('收款地址不是有效的 TRON 地址');
  const amount = parseAmount($('amount').value, decimals);
  // Locks what the user typed; the server-built transaction must encode exactly this transfer.
  state.lastTransfer = transferProposal(ethers, { manifest: manifest(), asset, recipientHex41: tw.address.toHex(recipient).toLowerCase(), amount, tokens }).transfer;
  const transfer = { asset, recipient, amount: $('amount').value.trim() };
  await loadPending(await postJson('/build-multisig', { signer: state.address, step: 'submit', action: TRANSFER_ACTION, transfer }));
  setStatus(builtStatus());
}

async function sign() {
  const tw = await wallet();
  const p = state.pending;
  await checkPending();
  const signed = await tw.trx.sign(structuredClone(p.tx));
  if (!appendsOneSignature(p.tx, signed)) throw Error('TronLink 返回的交易与核对的交易不一致，未提交');
  await loadPending(await postJson('/signature', { txID: p.tx.txID, signed }));
  setStatus('已签名并通过链上权重核对。' + (state.cfg.broadcastEnabled ? '可以广播。' : '服务未开启广播。'));
}

async function checkReceipt() {
  const p = state.pending;
  const txID = p?.tx.txID ?? $('receipt-result').dataset.txid;
  if (!txID) return 'NONE';
  const s = await getJson('/receipt?txID=' + txID);
  $('receipt-result').dataset.txid = txID;
  $('receipt-result').textContent = JSON.stringify({ txID, ...s, feeTrx: s.feeSun !== undefined ? s.feeSun / 1e6 : undefined }, null, 2);
  if (s.status === 'SUCCESS' || s.status === 'FAILED') {
    await refresh();
    setStatus(s.status === 'SUCCESS' ? `已上链成功：${txID}` : `交易失败：${s.receiptResult ?? ''} ${s.revert ?? ''}\n已记录并停止，不自动重试。`, s.status === 'FAILED');
  }
  return s.status;
}

function startReceiptPolling() {
  receiptTimer = clearTimer(receiptTimer);
  let rounds = 0;
  const tick = async () => {
    rounds += 1;
    let status = 'UNKNOWN';
    try {
      status = await checkReceipt();
    } catch (e) {
      setStatus('查链失败：' + errorText(e) + '。请稍后点“查回执”，不要重复发送。', true);
    }
    if (status === 'SUCCESS' || status === 'FAILED' || rounds >= 40) {
      receiptTimer = null;
      if (status !== 'SUCCESS' && status !== 'FAILED') setStatus('暂未查到结果。请稍后点“查回执”，不要重复发送。', true);
      updateButtons();
      return;
    }
    receiptTimer = setTimeout(tick, 3000);
  };
  receiptTimer = setTimeout(tick, 3000);
}

async function broadcast() {
  const { txID, response } = await postJson('/broadcast', { txID: state.pending.tx.txID });
  $('receipt-result').dataset.txid = txID;
  await refresh();
  setStatus(response.result === true
    ? `节点已接受 ${txID}，等待上链回执…（被接受不等于成功）`
    : `广播结果：${response.code ?? ''} ${response.message ?? response.error ?? ''}\n已记录，不会重发。正在查链。`, response.result !== true);
  startReceiptPolling();
}

async function discard() {
  await postJson('/discard', { txID: state.pending.tx.txID });
  await refresh();
  setStatus('已放弃未发送的交易。');
}

async function init() {
  state.cfg = await getJson('/config.json');
  for (const [value, text] of [['TRX', 'TRX'], ...tokens.map((t) => [t.symbol, `${t.symbol}（${t.base58}）`])]) $('asset').add(new Option(text, value));
  const m = state.cfg.manifest;
  if (m?.hex41?.multisig) for (const action of msigActions(m)) $('action').add(new Option(ACTION_TEXT[action] ?? action, action));
  if (state.cfg.config.mode === MSIG_FIRST_MODE) {
    $('native-link').hidden = true;
    $('mode').textContent = '部署模式：合约多签优先（msig-first）。多签从部署起就持有 Timelock 角色，没有治理账户，全程不需要账户权限变更。create → upgrade-v2 → upgrade-v3 → create-node-2 按顺序执行，每一步以前一步为 Timelock 前置操作。';
  }
  $('broadcast-mode').textContent = state.cfg.broadcastEnabled
    ? '广播：已开启（服务以 --enable-broadcast 启动）。'
    : '广播：未开启。可以构建、核对和签名；广播需用 --enable-broadcast 重启服务。';
  await refresh();
}

$('connect').addEventListener('click', () => withBusy(connect));
$('refresh').addEventListener('click', () => withBusy(refresh));
$('build-submit').addEventListener('click', () => withBusy(() => build('submit')));
$('build-confirm').addEventListener('click', () => withBusy(() => build('confirm')));
$('build-execute').addEventListener('click', () => withBusy(() => build('execute')));
$('build-revoke').addEventListener('click', () => withBusy(() => build('revoke')));
$('build-transfer').addEventListener('click', () => withBusy(buildTransfer));
$('build-cancel').addEventListener('click', () => withBusy(buildCancel));
$('build-replace').addEventListener('click', () => withBusy(buildReplace));
$('sign').addEventListener('click', () => withBusy(sign));
$('broadcast').addEventListener('click', () => withBusy(broadcast));
$('receipt').addEventListener('click', () => withBusy(checkReceipt));
$('discard').addEventListener('click', () => withBusy(discard));
$('reviewed').addEventListener('change', updateButtons);
init().catch((e) => setStatus('无法读取配置：' + errorText(e), true)).finally(updateButtons);
