import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {TronWeb, utils as tronUtils} from 'tronweb';
import * as bridge from './engine-bridge.mjs';
import {describeEngineError, formatStatisticsReport, maskSecret, normalizeMnemonic, normalizePrivateKey, parseAddressList,
  parseEvmChainId, parseHdIndex, parseJsonObject, parsePermissionId, toHexMessage, transferCost} from './engine-helpers.mjs';
import {computeLanes, GATE_REASONS, readGate} from './lane-gate.mjs';
import {networks, readPublicAccount} from './read-only.mjs';
import {attachVerifiedSignature, broadcastOutcome, confirmationState, explorers, TransferCheckError, transferProblems,
  validateTransfer, verifyUnsignedTransfer} from './transfer.mjs';

const TABS = ['账户', '本地转账', 'TRON 签名', 'EVM 签名', 'Ledger', '用户统计'];
const CONFIRM_POLL_MS = 3_000;
const CONFIRM_POLL_LIMIT = 20;
const readerFor = (network, timeout = 10_000) => new TronWeb({fullHost: networks[network].rpc, timeout});
const show = value => (typeof value === 'string' ? value : JSON.stringify(value, (_key, item) =>
  typeof item === 'bigint' ? item.toString() : item, 2));

function useTask() {
  const [state, setState] = useState({busy: false});
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const run = useCallback(async task => {
    setState({busy: true});
    try {
      const result = await task();
      if (alive.current) setState({busy: false, result});
    } catch (error) {
      if (alive.current) setState({busy: false, error: describeEngineError(error)});
    }
  }, []);
  const reset = useCallback(() => setState({busy: false}), []);
  return [state, run, reset];
}

function Outcome({state}) {
  if (state.busy) return <p role="status">处理中…</p>;
  if (state.error) return <p className="problem" role="alert">{state.error}</p>;
  if (state.result === undefined) return null;
  return <pre className="engine-output">{show(state.result)}</pre>;
}

function Secret({label, value}) {
  const [revealed, setRevealed] = useState(false);
  return <><dt>{label}</dt><dd className="address">{maskSecret(value, revealed)}{' '}
    <button type="button" className="link" onClick={() => setRevealed(current => !current)}>{revealed ? '隐藏' : '显示'}</button>
    {' '}<button type="button" className="link" onClick={() => void navigator.clipboard?.writeText(value)}>复制</button></dd></>;
}

function AccountTab({account, setAccount}) {
  const [mnemonic, setMnemonic] = useState('');
  const [accountIndex, setAccountIndex] = useState('0');
  const [addressIndex, setAddressIndex] = useState('0');
  const [privateKey, setPrivateKey] = useState('');
  const [problem, setProblem] = useState('');
  const normalized = normalizeMnemonic(mnemonic);
  const valid = normalized !== null && bridge.validateMnemonic(normalized);
  const indexes = [parseHdIndex(accountIndex), parseHdIndex(addressIndex)];

  const derive = () => {
    setProblem('');
    if (!valid) return setProblem('助记词无效（词数或校验和不符）。');
    if (indexes.includes(null)) return setProblem('账户序号和地址序号须为 0–2147483647 的整数。');
    try {
      setAccount({source: '助记词', ...bridge.deriveAccount({mnemonic: normalized, accountIndex: indexes[0], addressIndex: indexes[1]})});
    } catch (error) { setProblem(describeEngineError(error)); }
  };
  const importKey = () => {
    setProblem('');
    const key = normalizePrivateKey(privateKey);
    if (!key) return setProblem('私钥须为 64 位十六进制。');
    try {
      setAccount({source: '私钥', ...bridge.accountFromPrivateKey(key)});
      setPrivateKey('');
    } catch (error) { setProblem(describeEngineError(error)); }
  };

  return <div className="engine-grid">
    <p className="muted">助记词和私钥只保存在本页内存中，不写入存储、不发送到任何服务器，刷新页面即清除。</p>
    <label>助记词<textarea rows={3} value={mnemonic} onChange={e => setMnemonic(e.target.value)} autoComplete="off" spellCheck={false} /></label>
    <p className="muted">{mnemonic ? (valid ? '助记词校验通过。' : '助记词校验未通过。') : '可输入已有助记词，或生成新的 12 词助记词。'}</p>
    <div className="engine-row">
      <button type="button" className="secondary" onClick={() => setMnemonic(bridge.generateMnemonic())}>生成助记词</button>
      <label>账户序号<input value={accountIndex} onChange={e => setAccountIndex(e.target.value)} inputMode="numeric" /></label>
      <label>地址序号<input value={addressIndex} onChange={e => setAddressIndex(e.target.value)} inputMode="numeric" /></label>
      <button type="button" className="primary" onClick={derive}>派生账户</button>
    </div>
    <label>或导入私钥<input type="password" value={privateKey} onChange={e => setPrivateKey(e.target.value)} autoComplete="off" spellCheck={false} /></label>
    <div className="engine-row"><button type="button" className="primary" onClick={importKey}>导入私钥</button>
      {account && <button type="button" className="secondary" onClick={() => setAccount(null)}>清除本地账户</button>}</div>
    {problem && <p className="problem" role="alert">{problem}</p>}
    {account && <dl>
      <dt>来源</dt><dd>{account.source}</dd>
      {account.tron.path && <><dt>TRON 路径</dt><dd className="address">{account.tron.path}</dd></>}
      <dt>TRON 地址</dt><dd className="address">{account.tron.address}</dd>
      <Secret label="TRON 私钥" value={account.tron.privateKey} />
      {account.evm.path && <><dt>EVM 路径</dt><dd className="address">{account.evm.path}</dd></>}
      <dt>EVM 地址</dt><dd className="address">{account.evm.address}</dd>
      <Secret label="EVM 私钥" value={account.evm.privateKey} />
    </dl>}
  </div>;
}

const laneText = ready => (ready ? '已就绪' : '未就绪');

function LaneGate({gate, checked, busy, onRefresh}) {
  const {lanes} = gate;
  return <section className="lane-gate" aria-label="三通道门禁">
    <h3>SyncNode 三通道门禁</h3>
    <p className="muted">按付款账户读取 V2.5 通道状态：设备绑定、密钥库初始化两条通道均就绪才放行；交易授权通道只显示，不参与放行。</p>
    <dl>
      <dt>设备绑定</dt><dd>{checked ? laneText(lanes.deviceBindingReady) : '—'}{lanes.trustStatus ? '（' + lanes.trustStatus + '）' : ''}</dd>
      <dt>密钥库初始化</dt><dd>{checked ? laneText(lanes.keyVaultInitializeReady) : '—'}</dd>
      <dt>交易授权</dt><dd>{checked ? laneText(lanes.tradeAuthorizationReady) : '—'}（仅显示，不参与放行）</dd>
      <dt>门禁</dt><dd>{gate.open ? '已放行' : '未放行'}</dd>
    </dl>
    <p className={gate.open || !checked ? 'muted' : 'problem'} role="status">{busy ? GATE_REASONS.CHECKING : gate.message}</p>
    <button type="button" className="secondary" disabled={busy} onClick={onRefresh}>刷新通道</button>
  </section>;
}

function useLaneGate(address) {
  const [gate, setGate] = useState({open: false, reason: 'CHECKING', message: GATE_REASONS.CHECKING, lanes: computeLanes(null)});
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const check = useCallback(async () => {
    setBusy(true);
    const decision = await readGate({address});
    if (alive.current) { setGate(decision); setChecked(true); setBusy(false); }
    return decision;
  }, [address]);
  useEffect(() => { void check(); }, [check]);
  return {gate, checked, busy, check};
}

function SignerTransfer({network, address, sign, signerLabel, onConfirmed}) {
  const laneGate = useLaneGate(address);
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [mainnetAck, setMainnetAck] = useState(false);
  const [account, setAccount] = useState(null);
  const [phase, setPhase] = useState({step: 'idle'});
  const [revision, setRevision] = useState(0);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  useEffect(() => {
    let current = true;
    setAccount(null);
    const reader = readerFor(network, 8_000);
    readPublicAccount({rpc: reader.trx, profile: networks[network], address, toHex: TronWeb.address.toHex})
      .then(value => current && setAccount(value), () => current && setAccount({unavailable: true}));
    return () => { current = false; };
  }, [network, address, revision]);

  const busy = ['building', 'signing', 'broadcasting'].includes(phase.step);
  const check = validateTransfer({from: address, to, amountText: amount, balanceSun: account?.sun, isAddress: TronWeb.isAddress, toHex: TronWeb.address.toHex});
  const hint = (to || amount) && !check.ok && (check.reason !== 'insufficient-balance' || account?.sun !== undefined) ? transferProblems[check.reason] : '';
  const ready = account?.active === true;
  const canSubmit = ready && check.ok && !busy && laneGate.gate.open && !laneGate.busy && (network !== 'Mainnet' || mainnetAck);

  useEffect(() => {
    if (phase.step !== 'sent' || phase.confirmation) return;
    const reader = readerFor(network, 8_000);
    let active = true;
    let timer;
    const poll = async attempt => {
      let info;
      let state = {final: false};
      try { info = await reader.trx.getTransactionInfo(phase.txID); state = confirmationState(info); } catch { /* retry until the limit */ }
      if (!active) return;
      if (state.final || attempt >= CONFIRM_POLL_LIMIT) {
        setPhase(current => current.txID === phase.txID ? {...current, confirmation: state.final ? state : {final: false, timedOut: true}} : current);
        if (state.final && state.ok) onConfirmed?.({transaction: phase.transaction, sun: phase.sun, cost: transferCost(info)});
        setRevision(value => value + 1);
        return;
      }
      timer = setTimeout(() => void poll(attempt + 1), CONFIRM_POLL_MS);
    };
    timer = setTimeout(() => void poll(1), CONFIRM_POLL_MS);
    return () => { active = false; clearTimeout(timer); };
  }, [phase, network, onConfirmed]);

  const submit = async event => {
    event.preventDefault();
    if (!canSubmit) return;
    const set = value => { if (alive.current) setPhase(value); };
    const reader = readerFor(network);
    let unsigned;
    try {
      set({step: 'building'});
      const built = await reader.transactionBuilder.sendTrx(check.to, Number(check.sun), address);
      unsigned = verifyUnsignedTransfer(built, {from: address, to: check.to, sun: check.sun, toHex: TronWeb.address.toHex, txCheck: tronUtils.transaction.txCheck});
    } catch (error) {
      return set({step: 'failed', message: (error instanceof TransferCheckError ? error.message + '，' : '生成交易失败，') + '交易未发送。'});
    }
    const fresh = await laneGate.check();
    if (!fresh.open) return set({step: 'failed', message: '三通道门禁未放行：' + fresh.message + ' 交易未发送。'});
    let verified;
    try {
      set({step: 'signing'});
      verified = attachVerifiedSignature(unsigned, await sign(unsigned, reader));
    } catch (error) {
      return set({step: 'failed', message: (error instanceof TransferCheckError ? error.message : describeEngineError(error)) + ' 交易未发送。'});
    }
    try {
      set({step: 'broadcasting'});
      const outcome = broadcastOutcome(await reader.trx.sendRawTransaction(verified), unsigned.txID);
      if (!outcome.ok) return set({step: 'failed', message: outcome.message});
      if (alive.current) { setAmount(''); setMainnetAck(false); }
      set({step: 'sent', txID: outcome.txID, transaction: unsigned, sun: check.sun});
    } catch {
      set({step: 'failed', txID: unsigned.txID, message: '广播请求未得到节点响应，交易可能已发出。请先在区块浏览器核对交易哈希，确认未上链后再重试。'});
    }
  };

  const status = {building: '正在生成并核对交易…', signing: '正在用' + signerLabel + '签名…', broadcasting: '正在广播交易…'}[phase.step];
  const txLink = phase.txID && <a href={explorers[network] + phase.txID} target="_blank" rel="noreferrer" className="address">{phase.txID}</a>;
  return <form className="transfer" onSubmit={submit} aria-label="本地签名 TRX 转账">
    <LaneGate gate={laneGate.gate} checked={laneGate.checked} busy={laneGate.busy} onRefresh={() => void laneGate.check()} />
    <dl><dt>付款账户</dt><dd className="address">{address}</dd><dt>签名方式</dt><dd>{signerLabel}</dd>
      <dt>TRX 余额</dt><dd>{account?.trx !== undefined ? account.trx + ' TRX' : account?.unavailable ? '查询暂不可用' : '—'}</dd>
      {account && account.active === false && <><dt>账户状态</dt><dd>尚未激活</dd></>}</dl>
    {!ready && <p className="muted">账户余额查询成功且账户已激活后可转账。</p>}
    <label>收款地址<input value={to} onChange={e => setTo(e.target.value)} disabled={busy} autoComplete="off" spellCheck={false} placeholder="T…" /></label>
    <label>金额（TRX）<input value={amount} onChange={e => setAmount(e.target.value)} disabled={busy} inputMode="decimal" autoComplete="off" placeholder="0.000000" /></label>
    {hint && <p className="problem">{hint}</p>}
    {network === 'Mainnet' && <label className="ack"><input type="checkbox" checked={mainnetAck} disabled={busy} onChange={e => setMainnetAck(e.target.checked)} />
      我确认这是 Mainnet 真实资金转账，广播后无法撤回。</label>}
    <button type="submit" className="primary" disabled={!canSubmit}>签名并发送</button>
    {status && <p role="status">{status}</p>}
    {phase.step === 'failed' && <p className="problem" role="alert">{phase.message}{txLink && <> 交易哈希：{txLink}</>}</p>}
    {phase.step === 'sent' && <p role="status">
      {phase.confirmation?.final ? (phase.confirmation.ok ? '交易已上链（区块 ' + phase.confirmation.blockNumber + '）。' : '交易已上链但执行失败。')
        : phase.confirmation?.timedOut ? '交易已广播，暂未查到上链结果，请在区块浏览器核对。' : '交易已广播，等待上链确认…'}
      {' '}交易哈希：{txLink}</p>}
  </form>;
}

function TronSignTab({account, network}) {
  const [mode, setMode] = useState('message');
  const [input, setInput] = useState('');
  const [permission, setPermission] = useState('2');
  const [verifyMode, setVerifyMode] = useState('message');
  const [verifyData, setVerifyData] = useState('');
  const [signature, setSignature] = useState('');
  const [verifyAddress, setVerifyAddress] = useState('');
  const [signed, runSign] = useTask();
  const [verified, runVerify] = useTask();
  const key = account?.tron.privateKey;

  const sign = () => runSign(async () => {
    if (!key) throw Error('请先在“账户”中派生或导入本地账户。');
    if (mode === 'message') return bridge.tronTools.signMessage(key, toHexMessage(input), false);
    if (mode === 'messageV2') return bridge.tronTools.signMessage(key, input, true);
    const data = parseJsonObject(input);
    if (!data) throw Error('请输入 JSON 对象。');
    if (mode === 'typed') return bridge.tronTools.signTypedData(key, data);
    if (mode === 'transaction') return bridge.tronTools.signTransaction(key, data);
    const permissionId = parsePermissionId(permission);
    if (permissionId === null) throw Error('权限 ID 须为 0–15 的整数。');
    return bridge.tronTools.multiSign(key, data, permissionId, networks[network].rpc);
  });
  const verify = () => runVerify(async () => {
    if (verifyMode === 'message') return bridge.tronTools.verifyMessage(toHexMessage(verifyData), signature.trim(), verifyAddress.trim() || undefined, false);
    if (verifyMode === 'messageV2') return '签名地址：' + await bridge.tronTools.verifyMessage(verifyData, signature.trim(), undefined, true);
    const data = parseJsonObject(verifyData);
    if (!data) throw Error('请输入 TIP-712 JSON 对象。');
    return bridge.tronTools.verifyTypedData(data, signature.trim(), verifyAddress.trim());
  });

  return <div className="engine-grid">
    {!key && <p className="muted">签名需要本地账户；验证无需账户。</p>}
    <label>签名类型<select value={mode} onChange={e => setMode(e.target.value)}>
      <option value="message">消息签名 v1</option><option value="messageV2">消息签名 v2</option>
      <option value="typed">TIP-712 结构化数据</option><option value="transaction">交易签名（JSON）</option><option value="multisign">多重签名（JSON）</option>
    </select></label>
    <label>{mode.startsWith('message') ? '消息（文本或 0x 十六进制）' : 'JSON'}<textarea rows={5} value={input} onChange={e => setInput(e.target.value)} spellCheck={false} /></label>
    {mode === 'multisign' && <label>权限 ID<input value={permission} onChange={e => setPermission(e.target.value)} inputMode="numeric" /></label>}
    <button type="button" className="primary" disabled={signed.busy} onClick={sign}>签名</button>
    <Outcome state={signed} />
    <h3>验证签名</h3>
    <label>验证类型<select value={verifyMode} onChange={e => setVerifyMode(e.target.value)}>
      <option value="message">消息 v1</option><option value="messageV2">消息 v2（返回签名地址）</option><option value="typed">TIP-712</option>
    </select></label>
    <label>原文 / JSON<textarea rows={3} value={verifyData} onChange={e => setVerifyData(e.target.value)} spellCheck={false} /></label>
    <label>签名<input value={signature} onChange={e => setSignature(e.target.value)} spellCheck={false} /></label>
    {verifyMode !== 'messageV2' && <label>签名地址<input value={verifyAddress} onChange={e => setVerifyAddress(e.target.value)} spellCheck={false} placeholder="T…" /></label>}
    <button type="button" className="secondary" disabled={verified.busy} onClick={verify}>验证</button>
    <Outcome state={verified} />
  </div>;
}

function EvmSignTab({account}) {
  const [mode, setMode] = useState('message');
  const [input, setInput] = useState('');
  const [chainId, setChainId] = useState('1');
  const [eip1559, setEip1559] = useState(true);
  const [verifyMode, setVerifyMode] = useState('message');
  const [verifyData, setVerifyData] = useState('');
  const [signature, setSignature] = useState('');
  const [verifyAddress, setVerifyAddress] = useState('');
  const [signed, runSign] = useTask();
  const [verified, runVerify] = useTask();
  const key = account?.evm.privateKey;

  const sign = () => runSign(async () => {
    if (!key) throw Error('请先在“账户”中派生或导入本地账户。');
    if (mode === 'message') return bridge.evmTools.signMessage(key, input);
    const data = parseJsonObject(input);
    if (!data) throw Error('请输入 JSON 对象。');
    if (mode === 'typed') return bridge.evmTools.signTypedData(key, data);
    const chain = parseEvmChainId(chainId);
    if (chain === null) throw Error('链 ID 须为正整数。');
    return bridge.evmTools.signTransaction(key, {...data, chainId: chain}, chain, eip1559);
  });
  const verify = () => runVerify(async () => {
    if (!bridge.evmTools.validateAddress(verifyAddress.trim())) throw Error('EVM 地址无效。');
    if (verifyMode === 'message') return bridge.evmTools.verifyMessage(signature.trim(), verifyData, verifyAddress.trim());
    const unsigned = parseJsonObject(verifyData);
    const rsv = parseJsonObject(signature);
    if (!unsigned || !rsv) throw Error('请输入未签名交易 JSON 和 {r, s, v} 签名 JSON。');
    return bridge.evmTools.verifyTransaction(unsigned, rsv, verifyAddress.trim());
  });

  return <div className="engine-grid">
    {!key && <p className="muted">签名需要本地账户；验证无需账户。EVM 交易只做离线签名，本页不广播。</p>}
    <label>签名类型<select value={mode} onChange={e => setMode(e.target.value)}>
      <option value="message">personal_sign 消息</option><option value="typed">EIP-712 v4 结构化数据</option><option value="transaction">交易离线签名（JSON）</option>
    </select></label>
    <label>{mode === 'message' ? '消息（文本或 0x 十六进制）' : 'JSON'}<textarea rows={5} value={input} onChange={e => setInput(e.target.value)} spellCheck={false} /></label>
    {mode === 'transaction' && <div className="engine-row">
      <label>链 ID<input value={chainId} onChange={e => setChainId(e.target.value)} inputMode="numeric" /></label>
      <label className="ack"><input type="checkbox" checked={eip1559} onChange={e => setEip1559(e.target.checked)} />EIP-1559</label>
    </div>}
    <button type="button" className="primary" disabled={signed.busy} onClick={sign}>签名</button>
    <Outcome state={signed} />
    <h3>验证签名</h3>
    <label>验证类型<select value={verifyMode} onChange={e => setVerifyMode(e.target.value)}>
      <option value="message">消息签名</option><option value="transaction">交易签名（r/s/v）</option>
    </select></label>
    <label>{verifyMode === 'message' ? '原文' : '未签名交易 JSON'}<textarea rows={3} value={verifyData} onChange={e => setVerifyData(e.target.value)} spellCheck={false} /></label>
    <label>{verifyMode === 'message' ? '签名（0x…）' : '签名 JSON {"r","s","v"}'}<input value={signature} onChange={e => setSignature(e.target.value)} spellCheck={false} /></label>
    <label>签名地址<input value={verifyAddress} onChange={e => setVerifyAddress(e.target.value)} spellCheck={false} placeholder="0x…" /></label>
    <button type="button" className="secondary" disabled={verified.busy} onClick={verify}>验证</button>
    <Outcome state={verified} />
  </div>;
}

function LedgerTab({network, onConfirmed}) {
  const supported = useMemo(() => bridge.ledger.supported(), []);
  const [transport, setTransport] = useState(() => {
    const preferred = supported.hid ? 'hid' : 'ble';
    bridge.ledger.setTransport(preferred);
    return preferred;
  });
  const [ble, setBle] = useState(() => bridge.ledger.bleConnection());
  const [kind, setKind] = useState('tron');
  const [accountIndex, setAccountIndex] = useState('0');
  const [path, setPath] = useState(() => bridge.ledger.derivePath('tron', 0, 0));
  const [known, setKnown] = useState('');
  const [mode, setMode] = useState('message');
  const [input, setInput] = useState('');
  const [address, setAddress] = useState('');
  const [device, runDeviceTask] = useTask();
  const [signed, runSignTask] = useTask();
  const syncBle = useCallback(() => setBle(bridge.ledger.bleConnection()), []);
  // Refresh the Bluetooth link indicator after every device round-trip, successful or not.
  const runDevice = task => runDeviceTask(async () => { try { return await task(); } finally { syncBle(); } });
  const runSign = task => runSignTask(async () => { try { return await task(); } finally { syncBle(); } });

  const changeTransport = value => {
    bridge.ledger.setTransport(value);
    setTransport(value);
    setAddress('');
  };
  const disconnect = () => {
    bridge.ledger.disconnectBle();
    syncBle();
    setAddress('');
  };

  const changeKind = value => {
    setKind(value);
    setAddress('');
    setMode('message');
    const index = parseHdIndex(accountIndex);
    setPath(bridge.ledger.derivePath(value, index ?? 0, 0));
  };
  const changeIndex = value => {
    setAccountIndex(value);
    const index = parseHdIndex(value);
    if (index !== null) setPath(bridge.ledger.derivePath(kind, index, 0));
  };
  const readAddress = () => runDevice(async () => {
    const value = await bridge.ledger.address(kind, path.trim());
    setAddress(value);
    return {path: path.trim(), address: value};
  });
  const findAvailable = () => runDevice(async () => {
    const result = await bridge.ledger.available(kind, parseAddressList(known));
    setPath(result.path);
    setAddress(result.address);
    return result;
  });
  const sign = () => runSign(async () => {
    if (mode === 'message') return bridge.ledger.sign(kind, kind === 'tron' ? toHexMessage(input) : input, path.trim());
    if (mode === 'messageV2') return bridge.ledger.sign('tron', input, path.trim(), {isSignMessageV2: true});
    const data = parseJsonObject(input);
    if (!data) throw Error('请输入 JSON 对象。');
    if (mode === 'typed') return bridge.ledger.signTypedData(kind, data, path.trim());
    return bridge.ledger.sign(kind, data, path.trim(), kind === 'tron' ? {tronWebInstance: readerFor(network)} : undefined);
  });
  const signTransfer = useCallback((unsigned, reader) =>
    bridge.ledger.sign('tron', unsigned, path.trim(), {tronWebInstance: reader}).finally(syncBle), [path, syncBle]);
  if (!supported.hid && !supported.ble) {
    return <p className="muted">当前浏览器既不支持 WebHID（USB）也不支持 Web Bluetooth（蓝牙），无法连接 Ledger。
      电脑请用 Chrome / Edge 通过 USB；安卓手机请用 Chrome 通过蓝牙（Nano X / Stax / Flex）。iPhone 浏览器不支持。</p>;
  }
  return <div className="engine-grid">
    <div className="engine-row">
      <label>连接方式<select value={transport} onChange={e => changeTransport(e.target.value)}>
        {supported.hid && <option value="hid">USB（WebHID）</option>}
        {supported.ble && <option value="ble">蓝牙（Web Bluetooth）</option>}
      </select></label>
      {transport === 'ble' && ble.connected && <button type="button" className="secondary" onClick={disconnect}>断开蓝牙</button>}
    </div>
    {transport === 'ble' && <p className="muted">{ble.connected
      ? '蓝牙已连接：' + ble.name + '。后续操作复用此连接。'
      : '首次操作会弹出蓝牙设备选择框。请先打开手机蓝牙，解锁 Ledger（Nano X / Stax / Flex）并打开对应应用；首次配对需在设备上确认配对码。'}</p>}
    <div className="engine-row">
      <label>链<select value={kind} onChange={e => changeKind(e.target.value)}><option value="tron">TRON</option><option value="evm">EVM</option></select></label>
      <label>账户序号<input value={accountIndex} onChange={e => changeIndex(e.target.value)} inputMode="numeric" /></label>
    </div>
    <label>派生路径<input value={path} onChange={e => setPath(e.target.value)} spellCheck={false} /></label>
    <div className="engine-row">
      <button type="button" className="secondary" disabled={device.busy} onClick={() => runDevice(() => bridge.ledger.status(kind))}>检查设备状态</button>
      <button type="button" className="secondary" disabled={device.busy} onClick={readAddress}>读取地址</button>
      <button type="button" className="secondary" disabled={device.busy} onClick={findAvailable}>查找未使用地址</button>
    </div>
    <label>已使用地址（查找未使用地址时跳过，逗号或换行分隔）<textarea rows={2} value={known} onChange={e => setKnown(e.target.value)} spellCheck={false} /></label>
    <Outcome state={device} />
    <h3>Ledger 签名</h3>
    <label>签名类型<select value={mode} onChange={e => setMode(e.target.value)}>
      <option value="message">消息签名{kind === 'tron' ? ' v1' : ''}</option>
      {kind === 'tron' && <option value="messageV2">消息签名 v2</option>}
      <option value="typed">{kind === 'tron' ? 'TIP-712' : 'EIP-712'} 结构化数据</option>
      <option value="transaction">交易签名（JSON）</option>
    </select></label>
    <label>{mode.startsWith('message') ? '消息' : 'JSON'}<textarea rows={4} value={input} onChange={e => setInput(e.target.value)} spellCheck={false} /></label>
    <button type="button" className="primary" disabled={signed.busy} onClick={sign}>在 Ledger 上签名</button>
    <Outcome state={signed} />
    {kind === 'tron' && address && TronWeb.isAddress(address) && <>
      <h3>Ledger TRX 转账</h3>
      <SignerTransfer key={network + address + path + transport} network={network} address={address} sign={signTransfer} signerLabel="Ledger" onConfirmed={onConfirmed} />
    </>}
  </div>;
}

function StatisticsTab({network, account, deps, report}) {
  const [address, setAddress] = useState(account?.tron.address ?? '');
  const [records, runList] = useTask();
  const [action, runAction] = useTask();
  const refresh = useCallback(() => runList(() => bridge.statistics.list(network)), [network, runList]);
  useEffect(() => { void refresh(); }, [refresh]);

  const recordAssets = () => runAction(async () => {
    if (!TronWeb.isAddress(address.trim())) throw Error('TRON 地址无效。');
    await bridge.statistics.recordAssets(address.trim(), network, deps);
    await refresh();
    return '已记录 ' + address.trim() + ' 的资产快照。';
  });
  const buildReport = () => runAction(async () => {
    await bridge.statistics.report(deps);
    return '已生成上报内容（见下方）。';
  });

  return <div className="engine-grid">
    <p className="muted">统计数据保存在本浏览器 IndexedDB（{network}）。@tronlink/core 未内置上报地址，生成的上报内容只在本页显示，记录保持“待上报”。本地签名或 Ledger 转账上链成功后自动记一条交易统计。</p>
    <label>TRON 地址<input value={address} onChange={e => setAddress(e.target.value)} spellCheck={false} placeholder="T…" /></label>
    <div className="engine-row">
      <button type="button" className="secondary" disabled={action.busy} onClick={recordAssets}>记录资产快照</button>
      <button type="button" className="secondary" disabled={action.busy} onClick={buildReport}>生成上报内容</button>
      <button type="button" className="secondary" disabled={records.busy} onClick={refresh}>刷新记录</button>
    </div>
    <Outcome state={action} />
    {report && <pre className="engine-output">{formatStatisticsReport(report)}</pre>}
    <Outcome state={records} />
  </div>;
}

export default function EnginePanel({network}) {
  const [tab, setTab] = useState(TABS[0]);
  const [account, setAccount] = useState(null);
  const [report, setReport] = useState(null);
  const deps = useMemo(() => bridge.createStatisticsDeps({network, rpc: networks[network].rpc, onReport: setReport}), [network]);
  useEffect(() => setReport(null), [network]);
  const recordTransfer = useCallback(({transaction, sun, cost}) => {
    const owner = transaction?.raw_data?.contract?.[0]?.parameter?.value?.owner_address;
    if (typeof owner !== 'string') return;
    void bridge.statistics.recordTrxTransfer({address: TronWeb.address.fromHex(owner), transaction, sun, cost}, deps).catch(() => {});
  }, [deps]);
  const localKey = account?.tron.privateKey;
  const signLocal = useCallback(unsigned => bridge.tronTools.signTransaction(localKey, unsigned), [localKey]);
  return <section className="panel engine">
    <div className="panel-heading"><h2>TronLink Core 引擎</h2><span className="muted">网络：{network}</span></div>
    <nav className="engine-tabs" role="tablist">
      {TABS.map(name => <button key={name} type="button" role="tab" aria-selected={tab === name}
        className={tab === name ? 'active' : ''} onClick={() => setTab(name)}>{name}</button>)}
    </nav>
    <div hidden={tab !== '账户'}><AccountTab account={account} setAccount={setAccount} /></div>
    {tab === '本地转账' && (account
      ? <SignerTransfer key={network + account.tron.address} network={network} address={account.tron.address}
        sign={signLocal} signerLabel="本地私钥" onConfirmed={recordTransfer} />
      : <p className="muted">请先在“账户”中派生或导入本地账户。</p>)}
    {tab === 'TRON 签名' && <TronSignTab account={account} network={network} />}
    {tab === 'EVM 签名' && <EvmSignTab account={account} />}
    {tab === 'Ledger' && <LedgerTab network={network} onConfirmed={recordTransfer} />}
    {tab === '用户统计' && <StatisticsTab key={network} network={network} account={account} deps={deps} report={report} />}
  </section>;
}
