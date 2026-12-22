const SESSION_KEY = 'syncnode.tronlink-org-lab.session'
const MOCK_KEY = 'syncnode.lab.mock.v1'
const MOCK_ACCOUNT = 'LAB-001'
const MOCK_ADDRESS = 'TSyncNodeMockWallet111111111111111111'

const els = {
  title: document.getElementById('title'),
  info: document.getElementById('info'),
  network: document.getElementById('network'),
  btnMock: document.getElementById('btnMock'),
  btnLogout: document.getElementById('btnLogout'),
  btnExt: document.getElementById('btnExt'),
  session: document.getElementById('session'),
  status: document.getElementById('status'),
  mode: document.getElementById('mode'),
  netLabel: document.getElementById('netLabel'),
  addr: document.getElementById('addr'),
  account: document.getElementById('account'),
}

function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (raw) return JSON.parse(raw)
  } catch {
    /* ignore */
  }
  try {
    if (sessionStorage.getItem(MOCK_KEY) === MOCK_ACCOUNT) {
      return {
        status: 'connected',
        mode: 'MOCK',
        address: MOCK_ADDRESS,
        account: MOCK_ACCOUNT,
        network: els.network.value,
        broadcastEnabled: false,
      }
    }
  } catch {
    /* ignore */
  }
  return null
}

function writeSession(payload) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({...payload, at: new Date().toISOString()}))
  } catch {
    /* ignore */
  }
  try {
    if (payload?.mode === 'MOCK' && payload.status === 'connected') {
      sessionStorage.setItem(MOCK_KEY, MOCK_ACCOUNT)
    } else {
      sessionStorage.removeItem(MOCK_KEY)
    }
  } catch {
    /* ignore */
  }
}

function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY)
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.removeItem(MOCK_KEY)
  } catch {
    /* ignore */
  }
}

function showSession({status, mode, address, account}) {
  els.session.hidden = false
  els.status.textContent = status
  els.mode.textContent = mode
  els.netLabel.textContent = els.network.value
  els.addr.textContent = address
  els.account.textContent = account || '—'

  const active = status === 'connected' && mode === 'MOCK'
  els.title.textContent = active ? '已模拟登录' : '模拟登录'
  els.info.textContent = active
    ? `虚构账户 ${account || MOCK_ACCOUNT} · 仅 Lab · broadcast OFF`
    : '使用虚构账户体验登录流程。不连接真实钱包。'
  els.btnMock.hidden = active
  els.btnLogout.hidden = !active

  writeSession({
    status,
    mode,
    address,
    account: account || null,
    network: els.network.value,
    broadcastEnabled: false,
  })
}

function renderFromStore() {
  const s = readSession()
  if (s?.status === 'connected') {
    if (s.network) els.network.value = s.network
    showSession({
      status: s.status,
      mode: s.mode || 'MOCK',
      address: s.address || MOCK_ADDRESS,
      account: s.account || MOCK_ACCOUNT,
    })
    return
  }
  els.session.hidden = true
  els.btnMock.hidden = false
  els.btnLogout.hidden = true
  els.title.textContent = '模拟登录'
  els.info.textContent =
    '使用虚构账户体验登录流程。不连接真实 TronLink 钱包，无需密码 / 助记词 / 私钥。'
}

els.btnMock.addEventListener('click', () => {
  showSession({
    status: 'connected',
    mode: 'MOCK',
    address: MOCK_ADDRESS,
    account: MOCK_ACCOUNT,
  })
})

els.btnLogout.addEventListener('click', () => {
  clearSession()
  renderFromStore()
})

els.btnExt.addEventListener('click', () => {
  const has =
    typeof window.tronLink !== 'undefined' ||
    typeof window.tronWeb !== 'undefined' ||
    typeof window.syncNodeWallet !== 'undefined'
  if (!has) {
    showSession({
      status: 'extension_not_found',
      mode: 'DETECT',
      address: 'Load lab chrome-mv3 unpacked, then retry',
      account: '—',
    })
    els.btnMock.hidden = false
    els.btnLogout.hidden = true
    return
  }
  const address =
    window.tronWeb?.defaultAddress?.base58 ||
    window.syncNodeWallet?.address ||
    'detected'
  showSession({status: 'detected', mode: 'EXTENSION', address, account: 'extension'})
})

els.network.addEventListener('change', () => {
  if (!els.session.hidden) {
    els.netLabel.textContent = els.network.value
    const s = readSession()
    if (s) writeSession({...s, network: els.network.value})
  }
})

window.addEventListener('pageshow', renderFromStore)
renderFromStore()
