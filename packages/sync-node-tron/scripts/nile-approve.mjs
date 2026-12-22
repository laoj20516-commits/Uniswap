// Browser side of the user authorization page. Every fact shown before an approval (node logic, ops,
// owner, pause, balances, allowances, Permit2 domain and nonce) is read through the wallet's own node.
// Transactions are built by the wallet's node, re-checked against locally encoded calldata, signed in
// TronLink and sent once. The Permit2 signature never leaves this page's memory.
import { NILE, appendsOneSignature, chainIdFromGenesisBlockId } from '/gov-core.mjs';
import { TRANSFER_TOKENS, formatAmount, parseAmount } from '/msig-core.mjs';
import {
  MAX_UINT256,
  PERMIT2_ABI,
  PERMIT_DEADLINE_SECONDS,
  TRC20_ABI,
  approveCalldata,
  canPull,
  checkUserCallTx,
  nonceFromBytes,
  nonceUnused,
  nonceWord,
  permit2DomainSeparator,
  permitSignedBy,
  permitTransferTypedData,
  syncWithPermitCalldata,
  tronTypedData,
  walletEditedApprove,
} from '/approve-core.mjs';

const ethers = globalThis.ethers;
const $ = (id) => document.getElementById(id);
const token = TRANSFER_TOKENS.nile.find((t) => t.symbol === 'USDT');
/** Cap on what one user call may burn; approve ≈ 20k energy, syncWithPermit ≈ 60k energy on TRE. */
const USER_FEE_LIMIT = 100_000_000;
const ERC20 = new ethers.Interface(TRC20_ABI);
const P2 = new ethers.Interface(PERMIT2_ABI);
const state = { cfg: null, address: null, facts: null, pending: null, permit: null, busy: false };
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
  state.permit = null;
});

const errorText = (e) => (typeof e === 'string' ? e : e?.message ?? JSON.stringify(e));
function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').className = isError ? 'error' : '';
}
async function getJson(url) {
  const r = await fetch(url);
  const body = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw Error(body.error ?? `HTTP ${r.status}`);
  return body;
}
const usdt = (units) => `${formatAmount(units, token.decimals)} USDT`;
const allowanceText = (units) => (BigInt(units) === MAX_UINT256 ? '无限' : usdt(units));
const toBase58 = (hex41) => window.tronWeb.address.fromHex(hex41);
const evmToBase58 = (evm) => toBase58('41' + String(evm).slice(2).toLowerCase());
const node = () => state.cfg.manifest.base58.spender;
const nodeHex41 = () => state.cfg.manifest.hex41.spender;
const permit2 = () => state.cfg.manifest.base58.permit2;
const permit2Hex41 = () => state.cfg.manifest.hex41.permit2;
const SYNC_WITH_PERMIT = () => new ethers.Interface(state.cfg.abis.SyncEngineV2).getFunction('syncWithPermit').format('sighash');

function updateButtons() {
  const idle = !state.busy;
  const f = state.facts;
  const free = idle && !!f && !state.pending;
  $('connect').disabled = !idle;
  $('refresh').disabled = !idle || !state.address;
  const unlimitedOk = !$('unlimited').checked || $('unlimited-ack').checked;
  $('build-approve').disabled = !free || !$('approve-ack').checked || !unlimitedOk;
  $('build-revoke').disabled = !free || f.nodeAllowance === 0n;
  $('build-permit2-approve').disabled = !free || !$('permit2-ack').checked;
  $('build-permit2-revoke').disabled = !free || f.permit2Allowance === 0n;
  $('sign-permit').disabled = !free || !f.pull || f.paused || !$('permit-ack').checked || !!state.permit;
  $('drop-permit').disabled = !idle || !state.permit;
  $('permit-why').textContent = !f ? '' : !f.pull
    ? '暂不能签：节点当前是 DataNode V1，没有 syncWithPermit，签了也无法提交。治理把节点升级到 SyncEngineV2 / V3 后才可用。'
    : f.paused ? '暂不能签：节点已暂停。'
      : f.permit2Allowance === 0n ? '签名前需要先完成第 1 步（给 Permit2 额度），且额度不小于本次转出金额。' : '';
  $('build-sync-permit').disabled = !free || !state.permit?.simulated;
  const p = state.pending;
  $('reviewed').disabled = !idle || !p || !!p.sent;
  $('sign-send').disabled = $('reviewed').disabled || !$('reviewed').checked || !state.cfg?.broadcastEnabled;
  $('discard').disabled = !idle || !p || !!p.sent;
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

/** Constant call through the wallet's node. Returns null when the call reverts. */
async function read(tw, contract, iface, method, args = []) {
  const data = iface.encodeFunctionData(method, args);
  const r = await tw.transactionBuilder.triggerConstantContract(contract, iface.getFunction(method).format('sighash'), { rawParameter: data.slice(10) }, [], state.address);
  if (!r?.result?.result || r.transaction?.ret?.[0]?.ret === 'FAILED' || r.constant_result?.[0] === undefined) return null;
  const out = iface.decodeFunctionResult(method, '0x' + r.constant_result[0]);
  return out.length === 1 ? out[0] : out;
}
async function mustRead(tw, contract, iface, method, args = []) {
  const v = await read(tw, contract, iface, method, args);
  if (v === null) throw Error(`钱包节点读取 ${method} 失败`);
  return v;
}

async function connect() {
  state.address = null;
  state.facts = null;
  state.permit = null;
  if (window.tronLink && typeof window.tronLink.request === 'function') {
    const r = await window.tronLink.request({ method: 'tron_requestAccounts' });
    if (r && r.code && r.code !== 200) throw Error('TronLink 未授权本页：' + (r.message ?? r.code));
  }
  const tw = await waitForTronWeb(10000);
  if (!tw) throw Error('TronLink 未就绪：请解锁 TronLink 并切换到 Nile');
  const chainId = chainIdFromGenesisBlockId((await tw.trx.getBlockByNumber(0))?.blockID);
  if (chainId !== NILE.chainId) throw Error(`TronLink 当前网络不是 Nile（genesis chainId ${chainId}）`);
  state.address = tw.defaultAddress.base58;
  $('wallet').textContent = JSON.stringify({ network: 'Nile', address: state.address, trx: Number(await tw.trx.getBalance(state.address)) / 1e6 }, null, 2);
  await refresh();
}

function accountControl(account) {
  const keys = account?.owner_permission?.keys ?? [];
  if (keys.length > 1) return `${account.owner_permission.threshold}-of-${keys.length} 多签账户`;
  return '单个私钥账户（一人控制）';
}

async function governanceText() {
  try {
    const s = await getJson('/state');
    const delay = s.multisig?.timelockDelaySeconds ?? state.cfg.config.timelockDelaySeconds;
    const holder = s.multisig?.migrated
      ? `合约多签 ${s.multisig.address}（${s.multisig.threshold}/${s.multisig.owners.length}）`
      : s.governance
        ? `治理账户 ${s.governance.address}（${state.cfg.config.threshold}/3 原生多签）`
        : '未知';
    return `能。节点是可升级代理，升级只能经 Timelock ${state.cfg.manifest.base58.timelock}，延迟 ${delay} 秒；Timelock 的提议 / 执行权当前在 ${holder}（本地服务读取）。升级后转账规则可能改变，已有授权继续有效。`;
  } catch (e) {
    return `能。节点是可升级代理，经 Timelock ${state.cfg.manifest.base58.timelock} 升级（治理状态读取失败：${errorText(e)}）。`;
  }
}

async function refresh() {
  const tw = await wallet();
  const m = state.cfg.manifest;
  if (!m?.hex41?.spender) throw Error('部署清单里还没有节点；先完成 create');
  const version = await read(tw, node(), new ethers.Interface(['function version() view returns (string)']), 'version');
  const NODE = new ethers.Interface(state.cfg.abis.DataNode);
  const ops = evmToBase58(await mustRead(tw, node(), NODE, 'ops'));
  const owner = evmToBase58(await mustRead(tw, node(), NODE, 'owner'));
  const paused = await mustRead(tw, node(), NODE, 'paused');
  const me = '0x' + tw.address.toHex(state.address).slice(2).toLowerCase();
  const nodeEvm = '0x' + nodeHex41().slice(2);
  const balance = BigInt(await mustRead(tw, token.base58, ERC20, 'balanceOf', [me]));
  const nodeAllowance = BigInt(await mustRead(tw, token.base58, ERC20, 'allowance', [me, nodeEvm]));
  const permit2Allowance = BigInt(await mustRead(tw, token.base58, ERC20, 'allowance', [me, '0x' + permit2Hex41().slice(2)]));
  const p2 = await read(tw, permit2(), P2, 'allowance', [me, '0x' + token.hex41.slice(2), nodeEvm]);
  const opsAccount = await tw.trx.getAccount(ops).catch(() => null);
  const pull = canPull(version);
  const facts = { version, ops, owner, paused, balance, nodeAllowance, permit2Allowance, pull, permit2Node: p2 ? { amount: BigInt(p2[0]), expiration: Number(p2[1]) } : null };
  const changed = !state.facts || state.facts.ops !== ops || state.facts.version !== version || state.facts.owner !== owner;
  state.facts = facts;
  if (changed) for (const id of ['approve-ack', 'unlimited-ack', 'permit2-ack', 'permit-ack']) $(id).checked = false;

  const isNodeOwner = ops === state.cfg.config.nodeOwner?.base58;
  $('f-spender').innerHTML = '';
  $('f-spender').append(
    `节点合约 `, mono(node()), `（TRC-20 授权的 spender）。当前逻辑：${version ?? '读取失败'}。`,
    ` 方式二还会给 Permit2 合约 `, mono(permit2()), ` 一个额度。`,
  );
  $('f-ops').innerHTML = '';
  $('f-ops').append(`ops 地址 `, mono(ops), isNodeOwner ? '（= 本部署的节点所有者 nodeOwner）' : '（不是配置中的节点所有者，请谨慎）', `，${opsAccount ? accountControl(opsAccount) : '账户权限读取失败'}。所有转走的代币都直接进入这个地址，由它的持有人支配，不经过多签。`);
  $('f-who').textContent = pull
    ? '在你的额度内：任何人都可以调用 sync / batch 把你的代币转到 ops（不是转给调用者）；ops 或所有者可以调用 maintain，一次转走“额度和余额中较小者”。Permit2 签名：持有签名的任何人可在截止前提交，金额和去向固定。'
      + (/v3/i.test(version) ? ' V3 另有 ops 专用的 Permit2 AllowanceTransfer 拉取（需要你另签 PermitSingle 或在 Permit2 里授权给节点）；本页从不请求这种签名。' : '')
    : '当前逻辑（DataNode V1）没有转账函数，授权暂时不会被使用；但治理升级到 SyncEngineV2/V3 后，已有额度立即可被按上面的规则转走。';
  $('f-change').textContent = `能。所有者 ${owner} 可以随时把 ops 改成别的地址（config / setOps），ops 也可以自己移交（transferOps）；改了以后，额度内的转账去往新地址。本页每次构建交易前会重新读取 ops，变化时会清除你的确认勾选。`;
  $('f-upgrade').textContent = await governanceText();
  $('f-mine').textContent = [
    `余额 ${usdt(balance)}`,
    `给节点的授权 ${allowanceText(nodeAllowance)}`,
    `给 Permit2 的授权 ${allowanceText(permit2Allowance)}`,
    facts.permit2Node ? `Permit2 内给节点的额度 ${allowanceText(facts.permit2Node.amount)}${facts.permit2Node.amount > 0n ? `（到期 ${new Date(facts.permit2Node.expiration * 1000).toISOString()}）` : ''}` : 'Permit2 内额度读取失败',
    paused ? '节点已暂停，暂时不能转账' : '节点未暂停',
  ].join('；') + '。';
  const banner = [];
  if (!pull) banner.push('节点仍是 DataNode V1：现在授权不会立刻被使用，但升级后会。没有需要的话不要提前授权。');
  if (nodeAllowance === MAX_UINT256) banner.push('你给节点的是无限额度：ops 可以随时转走你这个地址上的全部 USDT。建议撤销或改成具体额度。');
  $('f-banner').textContent = banner.join('\n');
  $('f-banner').hidden = banner.length === 0;
  $('approve-ack-text').textContent = `我已阅读：授权给节点 ${node()}，额度内的 USDT 可以被任何人触发转到 ops ${ops}`;
  $('permit-ack-text').textContent = `我已核对：签名后，节点 ${node()} 可以一次性从我地址转走这笔 USDT 到 ops ${ops}`;
  setStatus(`已读取链上事实（${new Date().toISOString()}）。`);
}

function mono(text) {
  const s = document.createElement('span');
  s.className = 'mono';
  s.textContent = text;
  return s;
}

/** Has the wallet's node build `target.method(...)` from the connected address and checks it byte for byte. */
async function buildUserCall({ target, targetHex41, signature, data, summary }) {
  const tw = await wallet();
  const before = state.facts;
  await refresh();
  if (state.facts.ops !== before.ops || state.facts.version !== before.version) throw Error('ops 或节点逻辑刚刚发生变化，请重新阅读上表并重新勾选');
  // tronweb derives the selector from the signature text; the calldata check below catches any mismatch.
  const r = await tw.transactionBuilder.triggerSmartContract(target, signature, { feeLimit: USER_FEE_LIMIT, callValue: 0, rawParameter: data.slice(10) }, [], state.address);
  if (!r?.result?.result || !r.transaction) throw Error('钱包节点没有构建交易：' + JSON.stringify(r?.result ?? r).slice(0, 200));
  const problems = checkUserCallTx(ethers, r.transaction, { ownerHex41: tw.address.toHex(state.address).toLowerCase(), targetHex41, data, feeLimit: USER_FEE_LIMIT, nowMs: Date.now() });
  if (problems.length) throw Error('构建的交易没有通过核对，未签名：' + problems.join('；'));
  state.pending = { tx: r.transaction, summary, sent: false };
  $('reviewed').checked = false;
  $('pending-summary').textContent = summary;
  $('pending').textContent = JSON.stringify({ txID: r.transaction.txID, from: state.address, contract: target, data, feeLimitTrx: USER_FEE_LIMIT / 1e6, expiresUtc: new Date(r.transaction.raw_data.expiration).toISOString() }, null, 2);
  $('receipt-result').textContent = '';
  setStatus('交易已构建并核对。请在 1 分钟内核对后签名发送，过期需要重新构建。' + (state.cfg.broadcastEnabled ? '' : '\n本地服务没有开启 --enable-broadcast，本页不会发送。'));
}

function approveAmount() {
  if ($('unlimited').checked) return MAX_UINT256;
  return parseAmount($('approve-amount').value, token.decimals);
}

async function buildApprove(spenderKind, revoke) {
  const toNode = spenderKind === 'node';
  const spenderHex41 = toNode ? nodeHex41() : permit2Hex41();
  const spender = toNode ? node() : permit2();
  const amount = revoke ? 0n : toNode ? approveAmount() : parseAmount($('permit2-amount').value, token.decimals);
  const data = approveCalldata(ethers, { spenderHex41, amount });
  const who = toNode ? `节点 ${spender}` : `Permit2 ${spender}`;
  const summary = revoke
    ? `撤销：把你给${who}的 USDT 额度改为 0。之后不能再从你地址转走（已转走的不退回）。`
    : toNode
      ? `授权：允许${who}在 ${allowanceText(amount)} 内转走你的 USDT。转走的代币进入 ops ${state.facts.ops}。任何人可触发 sync，ops/所有者可一次转走全部额度。`
      : `授权：给${who} ${allowanceText(amount)} 的 USDT 额度。Permit2 只有凭你之后的签名才会转账；每条签名在这个额度内生效。`;
  const tag = toNode ? '【方式一 · 授权对象：节点】' : '【方式二第 1 步 · 授权对象：Permit2】';
  await buildUserCall({ target: token.base58, targetHex41: token.hex41, signature: ERC20.getFunction('approve').format('sighash'), data, summary: `${tag}\n${summary}\n代币合约 ${token.base58}，方法 approve。` });
}

async function signPermit() {
  const tw = await wallet();
  await refresh();
  const f = state.facts;
  if (!f.pull) throw Error('节点当前逻辑没有 syncWithPermit，暂不能使用 Permit2 签名');
  if (f.paused) throw Error('节点已暂停');
  const amount = parseAmount($('permit-amount').value, token.decimals);
  if (f.balance < amount) throw Error(`余额 ${usdt(f.balance)} 不足`);
  if (f.permit2Allowance < amount) throw Error(`给 Permit2 的额度 ${allowanceText(f.permit2Allowance)} 不足，先完成第 1 步`);
  if (typeof tw.trx._signTypedData !== 'function') throw Error('当前 TronLink 不支持 TIP-712 签名（trx._signTypedData）');
  const domainOnChain = await mustRead(tw, permit2(), P2, 'DOMAIN_SEPARATOR');
  if (domainOnChain !== permit2DomainSeparator(ethers, { chainId: NILE.chainId, permit2Hex41: permit2Hex41() })) throw Error('Permit2 的 DOMAIN_SEPARATOR 与本地计算不一致，停止');
  const nonce = nonceFromBytes(crypto.getRandomValues(new Uint8Array(32)));
  const me = '0x' + tw.address.toHex(state.address).slice(2).toLowerCase();
  if (!nonceUnused(await mustRead(tw, permit2(), P2, 'nonceBitmap', [me, nonceWord(nonce)]), nonce)) throw Error('随机编号已被使用，请重试');
  const block = await tw.trx.getCurrentBlock();
  const deadline = Math.floor(Number(block.block_header.raw_data.timestamp) / 1000) + PERMIT_DEADLINE_SECONDS;
  const typed = permitTransferTypedData({ chainId: NILE.chainId, permit2Hex41: permit2Hex41(), tokenHex41: token.hex41, amount, spenderHex41: nodeHex41(), nonce, deadline });
  const shown = tronTypedData(typed, toBase58);
  $('permit').textContent = '即将在 TronLink 签名（TIP-712）：\n' + JSON.stringify({ ...shown, 说明: `节点 ${node()} 可在 ${new Date(deadline * 1000).toISOString()} 前从你的地址一次性转走 ${usdt(amount)} 到 ops ${f.ops}` }, null, 2);
  const signature = await tw.trx._signTypedData(shown.domain, shown.types, shown.message);
  const userHex41 = tw.address.toHex(state.address).toLowerCase();
  if (!permitSignedBy(ethers, typed, signature, userHex41)) throw Error('签名没有还原到你的地址，已丢弃');
  const opsHex41 = tw.address.toHex(f.ops).toLowerCase();
  const data = syncWithPermitCalldata(ethers, { abis: state.cfg.abis, typed, fromHex41: userHex41, opsHex41, signature });
  const sim = await tw.transactionBuilder.triggerConstantContract(node(), SYNC_WITH_PERMIT(), { rawParameter: data.slice(10) }, [], state.address);
  const simulated = !!sim?.result?.result && sim.transaction?.ret?.[0]?.ret !== 'FAILED';
  state.permit = { typed, signature, data, opsHex41, amount, deadline, simulated };
  $('permit').textContent = `签名有效（还原为你的地址），只在本页内存中。截止 ${new Date(deadline * 1000).toISOString()}。\n`
    + (simulated ? `模拟 syncWithPermit 成功：${usdt(amount)} 将从你的地址转到 ops ${f.ops}。下一步构建交易。` : '模拟 syncWithPermit 失败，不能提交；请丢弃签名。');
  setStatus(simulated ? '签名完成并模拟通过。' : '模拟失败。', !simulated);
}

async function buildSyncPermit() {
  const p = state.permit;
  if (!p?.simulated) throw Error('没有可用的签名');
  if (Math.floor(Date.now() / 1000) >= p.deadline) throw Error('签名已过期，请丢弃后重签');
  const tw = await wallet();
  await refresh();
  if (tw.address.toHex(state.facts.ops).toLowerCase() !== p.opsHex41) throw Error('ops 已变化，签名对应的去向不再成立；请丢弃签名');
  await buildUserCall({
    target: node(), targetHex41: nodeHex41(), signature: SYNC_WITH_PERMIT(), data: p.data,
    summary: `提交 Permit2 签名：调用节点 ${node()} 的 syncWithPermit，把 ${usdt(p.amount)} 从你的地址转到 ops ${state.facts.ops}。签名只能用一次。`,
  });
}

async function signAndSend() {
  const p = state.pending;
  if (!p || p.sent) return;
  if (!state.cfg.broadcastEnabled) throw Error('本地服务没有开启 --enable-broadcast');
  if (Date.now() > p.tx.raw_data.expiration - 5000) throw Error('交易已过期，请放弃后重新构建');
  const tw = await wallet();
  const signed = await tw.trx.sign(structuredClone(p.tx));
  if (!appendsOneSignature(p.tx, signed)) {
    const edit = walletEditedApprove(ethers, p.tx, signed);
    if (edit) {
      throw Error(`TronLink 在签名时把授权额度从 ${allowanceText(edit.checkedAmount)} 改成了 ${allowanceText(edit.signedAmount)}，`
        + '和页面核对、说明的不一致，未发送。要用这个额度，请放弃这笔交易，在页面填写该额度重新构建；或在 TronLink 里不要修改额度。');
    }
    throw Error('TronLink 返回的交易与核对的交易不一致，未发送');
  }
  p.sent = true;
  updateButtons();
  const r = await tw.trx.sendRawTransaction(signed);
  const txID = p.tx.txID;
  $('receipt-result').textContent = `已发送 txID ${txID}\n节点回应：${JSON.stringify({ result: r?.result ?? null, code: r?.code ?? null })}`;
  if (r?.result !== true) {
    setStatus(`节点没有接受（txID ${txID}）。先在 TronScan 查这笔交易，不要直接重发。`, true);
    return;
  }
  if (String(p.tx.raw_data.contract[0].parameter.value.contract_address).toLowerCase() === nodeHex41()) state.permit = null;
  await pollReceipt(tw, txID);
}

function pollReceipt(tw, txID) {
  return new Promise((resolve) => {
    let tries = 0;
    receiptTimer = clearTimer(receiptTimer);
    receiptTimer = setInterval(async () => {
      tries += 1;
      // getTransactionInfo reads the solidity node (~1 min behind); the full node sees the receipt first.
      let info = await tw.trx.getUnconfirmedTransactionInfo(txID).catch(() => null);
      if (!info?.id) info = await tw.trx.getTransactionInfo(txID).catch(() => null);
      if (info?.id) {
        receiptTimer = clearTimer(receiptTimer);
        const ok = !(info.result === 'FAILED' || (info.receipt?.result && info.receipt.result !== 'SUCCESS'));
        $('receipt-result').textContent += `\n结果：${ok ? 'SUCCESS' : 'FAILED'}，区块 ${info.blockNumber}，能量 ${info.receipt?.energy_usage_total ?? 0}`;
        state.pending = null;
        $('pending').textContent = '（无）';
        $('pending-summary').textContent = '';
        try {
          await refresh();
          setStatus(ok ? '交易成功，已重新读取链上事实。' : '交易失败，已重新读取链上事实。', !ok);
        } catch (e) {
          setStatus(`交易${ok ? '成功' : '失败'}，但重新读取失败：${errorText(e)}`, true);
        }
        resolve();
      } else if (tries >= 40) {
        receiptTimer = clearTimer(receiptTimer);
        state.pending = null;
        $('pending').textContent = '（无）';
        $('pending-summary').textContent = '';
        setStatus(`两分钟内没查到结果（txID ${txID}）。请在 TronScan 查询，或点“重新读取链上事实”看额度是否已变，不要重发。`, true);
        resolve();
      }
    }, 3000);
  });
}

function dropPermit() {
  state.permit = null;
  $('permit').textContent = '（签名已从本页内存丢弃。它没有被提交过；截止时间过后自然失效。）';
}

function discard() {
  state.pending = null;
  $('pending').textContent = '（无）';
  $('pending-summary').textContent = '';
  setStatus('已放弃，未签名。');
}

$('connect').addEventListener('click', () => withBusy(connect));
$('refresh').addEventListener('click', () => withBusy(refresh));
$('build-approve').addEventListener('click', () => withBusy(() => buildApprove('node', false)));
$('build-revoke').addEventListener('click', () => withBusy(() => buildApprove('node', true)));
$('build-permit2-approve').addEventListener('click', () => withBusy(() => buildApprove('permit2', false)));
$('build-permit2-revoke').addEventListener('click', () => withBusy(() => buildApprove('permit2', true)));
$('sign-permit').addEventListener('click', () => withBusy(signPermit));
$('drop-permit').addEventListener('click', () => withBusy(async () => dropPermit()));
$('build-sync-permit').addEventListener('click', () => withBusy(buildSyncPermit));
$('sign-send').addEventListener('click', () => withBusy(signAndSend));
$('discard').addEventListener('click', () => withBusy(async () => discard()));
$('unlimited').addEventListener('change', () => {
  $('unlimited-ack-row').hidden = !$('unlimited').checked;
  $('unlimited-ack').checked = false;
  $('approve-amount').disabled = $('unlimited').checked;
  updateButtons();
});
for (const id of ['approve-ack', 'unlimited-ack', 'permit2-ack', 'permit-ack', 'reviewed']) $(id).addEventListener('change', updateButtons);

(async () => {
  try {
    state.cfg = await getJson('/config.json');
    $('broadcast-mode').textContent = state.cfg.broadcastEnabled ? '本地服务已开启广播：签名后会立即发送。' : '本地服务未开启广播（只读演示）：可以查看事实和构建交易，不会发送。';
    if (!state.cfg.manifest?.hex41?.spender) setStatus('部署清单里还没有节点。', true);
  } catch (e) {
    setStatus('读取配置失败：' + errorText(e), true);
  }
  updateButtons();
})();
