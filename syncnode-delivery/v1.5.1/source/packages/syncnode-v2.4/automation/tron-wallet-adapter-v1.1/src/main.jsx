import React, {useEffect, useMemo, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {WalletProvider, useWallet} from '@tronweb3/tronwallet-adapter-react-hooks';
import {WalletActionButton, WalletModalProvider} from '@tronweb3/tronwallet-adapter-react-ui';
import '@tronweb3/tronwallet-adapter-react-ui/style.css';
import {TronWeb} from 'tronweb';
import {createAdapters, directory} from './adapters.mjs';
import {assessConnection, connectionMessage, networks, readPublicAccount} from './read-only.mjs';
import './style.css';

const boundedEvents = (events, label) => [{label, at: new Date().toLocaleTimeString()}, ...events].slice(0, 8);

class WalletBoundary extends React.Component {
  state = {failed: false};
  static getDerivedStateFromError() { return {failed: true}; }
  componentDidCatch(_error, info) {
    // Only retain known component names. Never include errors, URLs or wallet values.
    const frames = (info.componentStack || '').split('\n')
      .map(line => line.trim().split(/\s+/)[1])
      .filter(name => ['App','Account','WalletProvider','WalletActionButton','NetworkSelector','WalletModalProvider'].includes(name));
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
  </section>;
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

const root = createRoot(document.getElementById('root'));
let projectId;
try {
  const response = await fetch('/config.json', {signal: AbortSignal.timeout(3000)});
  if (response.ok) ({projectId} = await response.json());
} catch { /* local adapters remain available */ }
root.render(<WalletBoundary><App projectId={projectId}/></WalletBoundary>);
