import { labApi, getLabToken, setLabToken } from './lab-client.js';

const els = {
  title: document.getElementById('title'),
  info: document.getElementById('info'),
  account: document.getElementById('account'),
  network: document.getElementById('network'),
  btnLogin: document.getElementById('btnLogin'),
  btnConnect: document.getElementById('btnConnect'),
  btnBind: document.getElementById('btnBind'),
  btnRevoke: document.getElementById('btnRevoke'),
  btnApprove: document.getElementById('btnApprove'),
  btnReject: document.getElementById('btnReject'),
  btnPerm: document.getElementById('btnPerm'),
  btnSim: document.getElementById('btnSim'),
  btnLogout: document.getElementById('btnLogout'),
  panel: document.getElementById('panel'),
  sid: document.getElementById('sid'),
  acc: document.getElementById('acc'),
  addr: document.getElementById('addr'),
  dev: document.getElementById('dev'),
  appr: document.getElementById('appr'),
  vault: document.getElementById('vault'),
  perm: document.getElementById('perm'),
  bal: document.getElementById('bal'),
};

function setActive(active) {
  for (const el of [
    els.btnConnect,
    els.btnBind,
    els.btnRevoke,
    els.btnApprove,
    els.btnReject,
    els.btnPerm,
    els.btnSim,
    els.btnLogout,
  ]) {
    if (el) el.hidden = !active;
  }
  if (els.btnLogin) els.btnLogin.hidden = active;
  if (els.title) els.title.textContent = active ? '已模拟登录' : '模拟登录';
}

function paint(session) {
  if (!session) {
    if (els.panel) els.panel.hidden = true;
    setActive(false);
    if (els.info) {
      els.info.textContent = '选择虚构账户，建立 Lab Session。无需密码 / 私钥 / 助记词。';
    }
    return;
  }
  if (els.panel) els.panel.hidden = false;
  setActive(true);
  if (els.sid) els.sid.textContent = session.sessionId;
  if (els.acc) els.acc.textContent = session.accountId;
  if (els.addr) els.addr.textContent = session.address;
  if (els.dev) els.dev.textContent = session.device?.status || 'UNBOUND';
  if (els.appr) els.appr.textContent = session.approval?.status || 'NONE';
  if (els.vault) {
    els.vault.textContent = session.keyVault?.integrityVerified ? 'OK' : 'BAD';
  }
  if (els.perm) els.perm.textContent = session.permissionState || '—';
  if (els.bal) els.bal.textContent = session.ledger?.balanceUsdt || '—';
  if (els.info) {
    els.info.textContent = `${session.badge || 'LAB / MOCK WALLET'} · ${session.label || session.accountId} · ${session.network} · broadcast OFF`;
  }
}

async function refresh() {
  if (!getLabToken()) {
    paint(null);
    return;
  }
  try {
    const { session } = await labApi.session();
    paint(session);
  } catch (e) {
    setLabToken(null);
    paint(null);
    if (els.info) els.info.textContent = e.message;
  }
}

async function boot() {
  try {
    const { accounts } = await labApi.accounts();
    if (els.account) {
      els.account.replaceChildren();
      for (const a of accounts) {
        const opt = document.createElement('option');
        opt.value = a.id;
        opt.textContent = `${a.id} · ${a.label}`;
        els.account.append(opt);
      }
    }
  } catch (e) {
    if (els.info) els.info.textContent = '无法加载账户：' + e.message;
  }
  await refresh();
}

els.btnLogin?.addEventListener('click', async () => {
  try {
    const data = await labApi.login({
      accountId: els.account?.value || 'LAB-001',
      network: els.network?.value || 'nile',
    });
    setLabToken(data.token, data.session);
    paint(data.session);
  } catch (e) {
    if (els.info) els.info.textContent = e.message;
  }
});

els.btnConnect?.addEventListener('click', async () => {
  try {
    paint((await labApi.connect()).session);
  } catch (e) {
    if (els.info) els.info.textContent = e.message;
  }
});

els.btnBind?.addEventListener('click', async () => {
  try {
    await labApi.bindDevice({ deviceId: 'LAB-DEVICE-IPHONE' });
    await refresh();
  } catch (e) {
    if (els.info) els.info.textContent = e.message;
  }
});

els.btnRevoke?.addEventListener('click', async () => {
  try {
    await labApi.revokeDevice();
    await refresh();
  } catch (e) {
    if (els.info) els.info.textContent = e.message;
  }
});

els.btnApprove?.addEventListener('click', async () => {
  try {
    await labApi.approval({ decision: 'approve', requestId: 'REQ-DEFAULT' });
    await refresh();
  } catch (e) {
    if (els.info) els.info.textContent = e.message;
  }
});

els.btnReject?.addEventListener('click', async () => {
  try {
    await labApi.approval({ decision: 'reject', requestId: `REQ-${Date.now()}` });
    await refresh();
  } catch (e) {
    if (els.info) els.info.textContent = e.message;
  }
});

els.btnPerm?.addEventListener('click', async () => {
  try {
    await labApi.setPermission({ state: 'ACTIVE3' });
    await refresh();
  } catch (e) {
    if (els.info) els.info.textContent = e.message;
  }
});

els.btnSim?.addEventListener('click', async () => {
  try {
    const { result } = await labApi.simulate({ kind: 'usdt_transfer', amount: '1' });
    if (els.info) {
      els.info.textContent = `虚拟交易 ${result.txId} · broadcast=${result.broadcast}`;
    }
    await refresh();
  } catch (e) {
    if (els.info) els.info.textContent = e.message;
  }
});

els.btnLogout?.addEventListener('click', async () => {
  try {
    await labApi.logout();
  } catch {
    /* ignore */
  }
  setLabToken(null);
  paint(null);
});

boot();
