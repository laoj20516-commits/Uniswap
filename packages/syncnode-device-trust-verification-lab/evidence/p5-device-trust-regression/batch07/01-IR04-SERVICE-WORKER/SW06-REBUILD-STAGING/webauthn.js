const bytes = value => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
const text = value => btoa(String.fromCharCode(...new Uint8Array(value))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function webAuthnErrorText(error) {
  switch (error?.name) {
    case 'NotAllowedError':
      return '用户取消或系统未允许本次验证，请重新操作。若弹出的是 Google Password Manager 的 PIN，那是 Google 的验证；要使用 Face ID，请在「设置 › 通用 › 自动填充与密码」启用 Apple「密码」并关闭 Google 自动填充，然后重新点击注册。';
    case 'InvalidStateError':
      return '该凭证可能已经注册';
    case 'NotSupportedError':
      return '当前凭证提供程序不支持请求';
    case 'SecurityError':
      return '检查 HTTPS、Origin 和 RP ID';
    case 'AbortError':
      return '操作被中断，请重新开始';
    default:
      return error?.message || '注册请求被拒绝';
  }
}

export function assertRegistrationOptions(options, page) {
  let userId;
  try { userId = bytes(options?.user?.id || ''); }
  catch { userId = new Uint8Array(); }
  if (page?.protocol !== 'https:' || options?.origin !== page.origin || options?.rpId !== page.hostname || !/^[A-Za-z0-9_-]{43}$/.test(options?.challenge || '') || userId.byteLength < 1 || userId.byteLength > 64) {
    throw Object.assign(Error('检查 HTTPS、Origin 和 RP ID'), { name: 'SecurityError' });
  }
}

export async function createDevicePasskey(options) {
  assertRegistrationOptions(options, location);
  const credential = await navigator.credentials.create({ publicKey: {
    challenge: bytes(options.challenge),
    rp: { name: 'SyncNode', id: location.hostname },
    user: { id: bytes(options.user.id), name: options.user.name, displayName: options.user.displayName },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
    timeout: 60000,
    attestation: 'none',
  } });
  if (!credential) throw Object.assign(Error('EMPTY_CREDENTIAL'), { name: 'EmptyCredential' });
  return {
    credentialId: credential.id,
    clientDataJSON: text(credential.response.clientDataJSON),
    attestationObject: text(credential.response.attestationObject),
  };
}

export async function assertDevicePasskey(challenge) {
  const credential = await navigator.credentials.get({ publicKey: {
    challenge: bytes(challenge),
    userVerification: 'required',
    timeout: 60000,
  } });
  return {
    credentialId: credential.id,
    clientDataJSON: text(credential.response.clientDataJSON),
    authenticatorData: text(credential.response.authenticatorData),
    signature: text(credential.response.signature),
    ...(credential.response.userHandle ? { userHandle: text(credential.response.userHandle) } : {}),
  };
}
