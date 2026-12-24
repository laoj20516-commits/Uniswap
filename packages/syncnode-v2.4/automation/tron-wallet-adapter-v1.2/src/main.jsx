import React, {useEffect, useMemo, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {WalletProvider, useWallet} from '@tronweb3/tronwallet-adapter-react-hooks';
import {WalletActionButton, WalletModalProvider} from '@tronweb3/tronwallet-adapter-react-ui';
import '@tronweb3/tronwallet-adapter-react-ui/style.css';
import {TronWeb, utils as tronUtils} from 'tronweb';
import {createAdapters, directory} from './adapters.mjs';
import {assessConnection, connectionMessage, networks, readPublicAccount} from './read-only.mjs';
import {attachVerifiedSignature, broadcastOutcome, confirmationState, explorers, signingMessage, TransferCheckError,
  transferProblems, validateTransfer, verifyUnsignedTransfer} from './transfer.mjs';
import './style.css';

const EnginePanel = React.lazy(() => import('./EnginePanel.jsx'));

const boundedEvents = (events, label) => [{label, at: new Date().toLocaleTimeString()}, ...events].slice(0, 8);

class EngineBoundary extends React.Component {
  state = {failed: false};
  static getDerivedStateFromError() { return {failed: true}; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="panel engine" role="alert">TronLink Core 引擎加载失败。
      <button className="secondary" onClick={() => this.setState({failed: false})}>重试</button></section>;
  }
}

function EngineSection({network}) {
  const [open, setOpen] = useState(false);
  if (!open) return <section className="panel engine"><div className="panel-heading"><h2>TronLink Core 引擎</h2>
    <button className="secondary" onClick={() => setOpen(true)}>打开引擎</button></div>
    <p className="muted">助记词 / 私钥派生、本地签名转账、TRON 与 EVM 签名验证、Ledger 硬件钱包、用户统计。</p></section>;
  return <EngineBoundary><React.Suspense fallback={<section className="panel engine"><p role="status">正在加载引擎…</p></section>}>
    <EnginePanel network={network} />
  </React.Suspense></EngineBoundary>;
}

class WalletBoundary extends React.Component {
  state = {failed: false};
  static getDerivedStateFromError() { return {failed: true}; }
  componentDidCatch(_error, info) {
    // Only retain known component names. Never include errors, URLs or wallet values.
    const frames = (info.componentStack || '').split('\n')
      .map(line => line.trim().split(/\s+/)[1])
      .filter(name => ['App','Account','Transfer','WalletProvider','WalletActionButton','NetworkSelector','WalletModalProvider'].includes(name));
    this.setState({frames: frames.slice(0,8).join(' → ') || 'WalletBoundary'});
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main role="alert">钱包界面加载失败。请检查钱包扩展后重试。
      <code>{this.state.frames}</code><button onClick={() => this.setState({failed: false, frames: null})}>重新加载钱包</button>
    </main>;
  }
}

function Account({network, event}) {
  const {wallet, connected, connecting, address} = useWallet();
  const adapter = wallet?.adapter;
  const [snapshot, setSnapshot] = useState(null);
  const [revision, refresh] = useState(0);
  const reverify = React.useCallback(() => refresh(previous => previous + 1), []);
  useEffect(() => {
    if (!connected || !adapter) return;
    let queued = false;
    let active = true;
    const recheck = () => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        if (active) refresh(previous => previous + 1);
      });
    };
    adapter.on('chainChanged', recheck);
    window.addEventListener('focus', recheck);
    return () => {
      active = false;
      adapter.off('chainChanged', recheck);
      window.removeEventListener('focus', recheck);
    };
  }, [adapter, connected]);
  useEffect(() => {
    setSnapshot(null);
    if (!connected || !adapter) return;
    let current = true;
    const publish = value => { if (current) setSnapshot({adapter, address, network, revision, ...value}); };
    const inspect = async () => {
      let walletNetwork;
      try { if (typeof adapter.network === 'function') walletNetwork = await adapter.network(); }
      catch { /* network remains unconfirmed */ }
      if (!current) return;
      const state = assessConnection({connected, address, walletNetwork, selectedNetwork: network}, TronWeb.isAddress);
      event({verified: '账户及钱包网络已核对', 'network-unconfirmed': '钱包网络未核验',
        'network-mismatch': '钱包网络与所选网络不一致', 'invalid-account': '钱包账户格式无效'}[state]);
      if (state !== 'verified') return publish({state});
      try {
        const profile = networks[network];
        const reader = new TronWeb({fullHost: profile.rpc, timeout: 8_000});
        const account = await readPublicAccount({rpc: reader.trx, profile, address, toHex: TronWeb.address.toHex});
        publish({state, account});
      } catch {
        publish({state, unavailable: true});
      }
    };
    void inspect().catch(() => publish({state: 'inspection-error'}));
    return () => { current = false; };
  }, [adapter, connected, address, network, revision, event]);
  const visible = connected && snapshot && adapter && snapshot.adapter === adapter && snapshot.address === address &&
    snapshot.network === network && snapshot.revision === revision ? snapshot : null;
  const descriptions = {'inspection-error': '账户核对失败，请重新核对。', 'network-unconfirmed': '钱包已连接，网络未核验。', 'network-mismatch': '钱包网络与所选网络不一致。',
    'invalid-account': '钱包账户格式无效。', verified: '钱包网络与账户已核对。'};
  return <section className="panel account">
    <div className="panel-heading"><h2>公开账户</h2><WalletActionButton /></div>
    <p role="status">{connecting ? '等待钱包确认…' : connected ? descriptions[visible?.state] ?? '正在核对钱包状态…' : '请选择并连接 TRON 钱包。'}</p>
    {connected && typeof address === 'string' && TronWeb.isAddress(address) &&
      <dl><dt>账户地址</dt><dd className="address">{address}</dd><dt>查询网络</dt><dd>{network}</dd>
        <dt>TRX 余额</dt><dd>{visible?.account ? visible.account.trx + ' TRX' : visible?.unavailable ? '查询暂不可用' : '—'}</dd>
        {visible?.account && !visible.account.active && <><dt>账户状态</dt><dd>尚未激活</dd></>}
      </dl>}
    {connected && <button className="secondary" onClick={() => refresh(previous => previous + 1)}>重新核对账户</button>}
    {connected && adapter && typeof address === 'string' && TronWeb.isAddress(address) &&
      <Transfer key={adapter.name + address} network={network} adapter={adapter} address={address} event={event}
        ready={visible?.state === 'verified' && visible.account?.active === true} balanceSun={visible?.account?.sun}
        done={reverify} />}
  </section>;
}

const CONFIRM_POLL_MS = 3_000;
const CONFIRM_POLL_LIMIT = 20;

function Transfer({network, adapter, address, ready, balanceSun, event, done}) {
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [mainnetAck, setMainnetAck] = useState(false);
  const [phase, setPhase] = useState({step: 'idle'});
  const alive = React.useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const busy = ['building', 'signing', 'broadcasting'].includes(phase.step);
  const check = validateTransfer({from: address, to, amountText: amount, balanceSun, isAddress: TronWeb.isAddress, toHex: TronWeb.address.toHex});
  const hint = (to || amount) && !check.ok && (check.reason !== 'insufficient-balance' || balanceSun !== undefined) ? transferProblems[check.reason] : '';
  const canSubmit = ready && check.ok && !busy && (network !== 'Mainnet' || mainnetAck);

  useEffect(() => {
    if (phase.step !== 'sent' || phase.confirmation) return;
    const reader = new TronWeb({fullHost: networks[network].rpc, timeout: 8_000});
    let active = true;
    let timer;
    const poll = async attempt => {
      let state = {final: false};
      try { state = confirmationState(await reader.trx.getTransactionInfo(phase.txID)); } catch { /* retry until the limit */ }
      if (!active) return;
      if (state.final || attempt >= CONFIRM_POLL_LIMIT) {
        event(state.final ? (state.ok ? '交易已上链' : '交易上链但执行失败') : '暂未查到上链结果');
        setPhase(current => current.txID === phase.txID ? {...current, confirmation: state.final ? state : {final: false, timedOut: true}} : current);
        done();
        return;
      }
      timer = setTimeout(() => void poll(attempt + 1), CONFIRM_POLL_MS);
    };
    timer = setTimeout(() => void poll(1), CONFIRM_POLL_MS);
    return () => { active = false; clearTimeout(timer); };
  }, [phase, network, event, done]);

  const submit = async submitEvent => {
    submitEvent.preventDefault();
    if (!canSubmit) return;
    const set = value => { if (alive.current) setPhase(value); };
    const reader = new TronWeb({fullHost: networks[network].rpc, timeout: 10_000});
    let unsigned;
    try {
      set({step: 'building'});
      let walletNetwork;
      try { if (typeof adapter.network === 'function') walletNetwork = await adapter.network(); } catch { /* treated as unconfirmed */ }
      if (assessConnection({connected: true, address, walletNetwork, selectedNetwork: network}, TronWeb.isAddress) !== 'verified') {
        throw new TransferCheckError('钱包网络与所选网络不一致');
      }
      const built = await reader.transactionBuilder.sendTrx(check.to, Number(check.sun), address);
      unsigned = verifyUnsignedTransfer(built, {from: address, to: check.to, sun: check.sun,
        toHex: TronWeb.address.toHex, txCheck: tronUtils.transaction.txCheck});
    } catch (error) {
      event('转账未发起');
      return set({step: 'failed', message: (error instanceof TransferCheckError ? error.message + '，' : '生成交易失败，') + '交易未发送。'});
    }
    let verified;
    try {
      set({step: 'signing'});
      event('已请求钱包签名');
      verified = attachVerifiedSignature(unsigned, await adapter.signTransaction(unsigned));
    } catch (error) {
      event('签名未完成');
      return set({step: 'failed', message: error instanceof TransferCheckError ? error.message + '，交易未发送。' : signingMessage(error)});
    }
    try {
      set({step: 'broadcasting'});
      const outcome = broadcastOutcome(await reader.trx.sendRawTransaction(verified), unsigned.txID);
      if (!outcome.ok) {
        event('节点拒绝广播');
        return set({step: 'failed', message: outcome.message});
      }
      event('交易已广播');
      if (alive.current) { setAmount(''); setMainnetAck(false); }
      set({step: 'sent', txID: outcome.txID});
    } catch {
      event('广播结果未知');
      set({step: 'failed', txID: unsigned.txID, message: '广播请求未得到节点响应，交易可能已发出。请先在区块浏览器核对交易哈希，确认未上链后再重试。'});
    }
  };

  const status = {
    building: '正在生成并核对交易…', signing: '请在钱包中核对收款地址和金额后确认签名…', broadcasting: '正在广播交易…',
  }[phase.step];
  const txLink = phase.txID && <a href={explorers[network] + phase.txID} target="_blank" rel="noreferrer" className="address">{phase.txID}</a>;
  return <form className="transfer" onSubmit={submit} aria-label="TRX 转账">
    <h3>TRX 转账</h3>
    {!ready && <p className="muted">账户与钱包网络核对通过且账户已激活后可转账。</p>}
    <label>收款地址<input value={to} onChange={e => setTo(e.target.value)} disabled={busy} autoComplete="off" spellCheck={false} placeholder="T…" /></label>
    <label>金额（TRX）<input value={amount} onChange={e => setAmount(e.target.value)} disabled={busy} inputMode="decimal" autoComplete="off" placeholder="0.000000" /></label>
    {hint && <p className="problem">{hint}</p>}
    {network === 'Mainnet' && <label className="ack"><input type="checkbox" checked={mainnetAck} disabled={busy} onChange={e => setMainnetAck(e.target.checked)} />
      我确认这是 Mainnet 真实资金转账，广播后无法撤回。</label>}
    <button type="submit" className="primary" disabled={!canSubmit}>在钱包中签名并发送</button>
    {status && <p role="status">{status}</p>}
    {phase.step === 'failed' && <p className="problem" role="alert">{phase.message}{txLink && <> 交易哈希：{txLink}</>}</p>}
    {phase.step === 'sent' && <p role="status">
      {phase.confirmation?.final ? (phase.confirmation.ok ? '交易已上链（区块 ' + phase.confirmation.blockNumber + '）。' : '交易已上链但执行失败。')
        : phase.confirmation?.timedOut ? '交易已广播，暂未查到上链结果，请在区块浏览器核对。' : '交易已广播，等待上链确认…'}
      {' '}交易哈希：{txLink}</p>}
  </form>;
}

function App({projectId}) {
  const [network, setNetwork] = useState('Mainnet');
  const [events, setEvents] = useState([]);
  const [problem, setProblem] = useState('');
  const adapters = useMemo(() => createAdapters(network, projectId), [network, projectId]);
  const record = React.useCallback(label => { if (label) setEvents(events => boundedEvents(events, label)); }, []);
  const handleError = React.useCallback(error => {
    const label = connectionMessage(error);
    setProblem(label);
    record(label);
  }, [record]);
  return <main>
    <header><span className="brand">SYNCNODE</span><h1>TRON 钱包</h1><p>连接钱包并查询所选网络中的公开账户。</p></header>
    <WalletProvider key={network} adapters={adapters} autoConnect={false}
      localStorageKey={'syncnode-tron-adapter-' + network} onError={handleError}>
      <WalletModalProvider>
        <NetworkSelector network={network} change={value => { setNetwork(value); setProblem(''); setEvents([]); }} />
        {problem && <p className="problem" role="alert">{problem}</p>}
        <Account network={network} event={record} />
      </WalletModalProvider>
    </WalletProvider>
    <EngineSection network={network} />
    <div className="columns">
      <section className="panel"><h2>钱包目录</h2><ul className="directory">
        {directory.map(([name, channel]) => <li key={name}><b>{name}</b><span>{channel}{name === 'WalletConnect' && !projectId ? ' · 未配置' : ''}</span></li>)}
      </ul></section>
      <section className="panel"><h2>本页连接记录</h2>
        {events.length ? <ul className="events">{events.map((item, index) => <li key={index}><time>{item.at}</time>{item.label}</li>)}</ul> : <p>暂无连接记录。</p>}
      </section>
    </div>
  </main>;
}

function NetworkSelector({network, change}) {
  const {connected, connecting, disconnecting} = useWallet();
  return <label className="network">查询网络
    <select value={network} disabled={connected || connecting || disconnecting} onChange={event => change(event.target.value)}>
      {Object.keys(networks).map(name => <option key={name}>{name}</option>)}
    </select>
  </label>;
}

function Root() {
  const [projectId, setProjectId] = useState();
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    (async () => {
      try {
        const response = await fetch('config.json', {signal: controller.signal});
        if (response.ok) {
          const data = await response.json();
          if (active) setProjectId(data.projectId);
        }
      } catch { /* local adapters remain available */ }
      finally { clearTimeout(timer); }
    })();
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, []);
  return <WalletBoundary><App projectId={projectId}/></WalletBoundary>;
}

const root = createRoot(document.getElementById('root'));
root.render(<Root/>);
