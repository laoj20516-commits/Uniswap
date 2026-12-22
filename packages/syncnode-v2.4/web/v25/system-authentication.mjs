const $ = id => document.getElementById(id);
const root = '/api/unified-auth';
const decode = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const encode = data => btoa(String.fromCharCode(...new Uint8Array(data))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function api(path, method = 'GET', body) {
  const response = await fetch(root + path, {
    method, cache: 'no-store',
    headers: {...(method !== 'GET' ? {'x-syncnode-csrf': '1'} : {}), ...(body ? {'content-type': 'application/json'} : {})},
    ...(body ? {body: JSON.stringify(body)} : {}),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    if (path === '/session' && method === 'GET' && response.status === 401 && document.body.hasAttribute('data-public-login')) {
      return {systemAuthenticated: false, enrollmentAvailable: payload.enrollmentAvailable === true};
    }
    throw Error(payload.error || '系统认证暂不可用');
  }
  return response.status === 204 ? null : response.json();
}

async function showSession() {
  const state = await api('/session');
  $('system-auth').hidden = false;
  $('system-enrollment').hidden = !state.enrollmentAvailable;
  $('system-login').hidden = state.enrollmentAvailable || state.systemAuthenticated;
  $('system-logout').hidden = !state.systemAuthenticated;
  $('system-auth-status').textContent = state.systemAuthenticated ? '系统已登录' :
    state.enrollmentAvailable ? '请先登记获准的系统认证设备。' :
      document.body.hasAttribute('data-public-login') ? '请使用已登记的 Passkey 登录。' : '登录后可读取已批准钱包的公开账户信息。';
}

async function ceremony(kind, body) {
  if (!window.isSecureContext || !window.PublicKeyCredential) throw Error('此浏览器需要在安全连接上使用 Passkey');
  const {options} = await api('/' + kind + '/options', 'POST', body);
  const publicKey = {...options, challenge: decode(options.challenge)};
  const registration = kind === 'register';
  if (registration) publicKey.user = {...options.user, id: decode(options.user.id)};
  else publicKey.allowCredentials = options.allowCredentials.map(item => ({...item, id: decode(item.id)}));
  const credential = await navigator.credentials[registration ? 'create' : 'get']({publicKey});
  if (!credential) throw Error('Passkey 操作已取消');
  const data = credential.response;
  const response = {clientDataJSON: encode(data.clientDataJSON)};
  if (registration) response.attestationObject = encode(data.attestationObject);
  else {
    response.authenticatorData = encode(data.authenticatorData);
    response.signature = encode(data.signature);
  }
  await api('/' + kind + '/verify', 'POST', {id: credential.id, response});
}

async function act(action) {
  const buttons = [...$('system-auth').querySelectorAll('button')];
  if (buttons.some(button => button.disabled)) return;
  for (const button of buttons) button.disabled = true;
  try {
    await action();
    await showSession();
    window.dispatchEvent(new Event('syncnode-system-session-changed'));
  } catch (error) {
    $('system-auth-status').textContent = error.name === 'NotAllowedError' ? 'Passkey 操作已取消或超时。' : error.message;
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}

$('system-enrollment').onsubmit = event => {
  event.preventDefault();
  const input = event.currentTarget.elements.token;
  const token = input.value.trim();
  input.value = '';
  void act(() => ceremony('register', {token}));
};
$('system-login').onclick = () => act(() => ceremony('login', {}));
$('system-logout').onclick = () => act(() => api('/session', 'DELETE'));
void showSession().catch(() => { $('system-auth-status').textContent = '系统认证暂不可用。'; });
