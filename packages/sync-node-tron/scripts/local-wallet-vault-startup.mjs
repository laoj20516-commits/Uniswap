// Startup view of the VAULT key source. It reads the envelope file, validates it strictly and compares it with the
// trusted configuration: the vaultId from .env, the server's fixed rpId, the configured A, and credential ownership from
// the server's account records (lw_credentials + lw_users). It never decrypts, never asks for PRF / recovery secrets and
// never creates a signer: "envelope readable" and "binding trusted" are reported separately from "wallet unlocked",
// which is always false here. Any problem keeps the wallet locked with an explicit reason; nothing falls back to a raw
// key. `binding.allowedCredentialIds` in the envelope is ignored for authorization.
import fs from 'node:fs';
import { MAX_ENVELOPE_BYTES, VaultError, parseVaultEnvelope } from './local-wallet-vault-format.mjs';

export const LOCAL_WALLET_RP_ID = 'localhost';

const ENVELOPE_PROBLEM = Object.freeze({
  ENVELOPE_TOO_LARGE: 'VAULT_TOO_LARGE',
  UNSUPPORTED_VERSION: 'VAULT_VERSION_UNSUPPORTED',
  BAD_ENVELOPE: 'VAULT_MALFORMED',
});

const lockedState = () => ({
  envelopeReadable: false,
  bindingTrusted: false,
  unlocked: false,
  signerAvailable: false,
  envelope: null,
  trustedBinding: null,
  problems: [],
});

/**
 * Inspect a configured vault at startup. `credentials` are the server's records
 * `[{ credentialId, userId, ownerHex41, revoked, userDisabled }]`, or null when they could not be read.
 * Returns the locked state; `trustedBinding` is set only when every check passed.
 */
export function inspectVaultAtStartup({
  vaultFile, vaultId, ownerHex41, rpId, credentials,
  statFile = (f) => fs.statSync(f), readFile = (f) => fs.readFileSync(f, 'utf8'),
}) {
  const state = lockedState();
  const problem = (code, message) => { state.problems.push({ code, message }); return state; };
  if (!vaultFile || !vaultId) return problem('VAULT_CONFIG_INCOMPLETE', '金库文件路径或金库标识未配置');
  if (!ownerHex41) return problem('VAULT_OWNER_UNKNOWN', '未配置有效的 A，无法核对金库');
  if (!rpId) return problem('VAULT_RP_UNKNOWN', '服务端 rpId 未知，无法核对金库绑定');

  let stat;
  try {
    stat = statFile(vaultFile);
  } catch (e) {
    return e?.code === 'ENOENT' ? problem('VAULT_FILE_MISSING', '金库文件不存在') : problem('VAULT_FILE_UNREADABLE', `金库文件无法读取（${e?.code ?? 'error'}）`);
  }
  if (!stat.isFile()) return problem('VAULT_FILE_UNREADABLE', '金库路径不是普通文件');
  if (stat.size > MAX_ENVELOPE_BYTES) return problem('VAULT_TOO_LARGE', `金库文件超过 ${MAX_ENVELOPE_BYTES} 字节`);

  let envelope;
  try {
    envelope = parseVaultEnvelope(readFile(vaultFile));
  } catch (e) {
    if (e instanceof VaultError) return problem(ENVELOPE_PROBLEM[e.code] ?? 'VAULT_MALFORMED', `金库信封无效：${e.message}`);
    return problem('VAULT_FILE_UNREADABLE', `金库文件无法读取（${e?.code ?? 'error'}）`);
  }
  state.envelopeReadable = true;
  state.envelope = envelope;

  if (envelope.vaultId !== vaultId) problem('VAULT_BINDING_MISMATCH', '金库标识与配置不一致');
  if (envelope.binding.rpId !== rpId) problem('VAULT_BINDING_MISMATCH', `金库绑定的 rpId 不是本服务的 ${rpId}`);
  if (envelope.owner.hex41 !== ownerHex41) problem('VAULT_OWNER_MISMATCH', '金库记录的地址与配置的 A 不一致');

  const credentialId = envelope.binding.credentialId;
  if (!Array.isArray(credentials)) {
    problem('VAULT_CREDENTIALS_UNAVAILABLE', '无法读取服务端凭据记录，不能确认金库凭据归属');
  } else {
    const record = credentials.find((c) => c.credentialId === credentialId) ?? null;
    if (!record) problem('VAULT_CREDENTIAL_UNKNOWN', '金库绑定的凭据不在服务端账户记录中');
    else if (record.revoked) problem('VAULT_CREDENTIAL_REVOKED', '金库绑定的凭据已被撤销');
    else if (record.userDisabled) problem('VAULT_CREDENTIAL_DISABLED', '金库绑定凭据所属的用户已停用');
    else if (record.ownerHex41 !== ownerHex41) problem('VAULT_CREDENTIAL_OWNER_MISMATCH', '金库绑定的凭据不属于配置的 A 的账户');
  }

  if (!state.problems.length) {
    state.bindingTrusted = true;
    state.trustedBinding = { vaultId, rpId, credentialId };
  }
  return state;
}

/**
 * Trusted binding for an unlock attempt by the credential that just authenticated. `credentialRecord` must come from the
 * server's records for the verified assertion (never from the envelope or the request body), must be the credential
 * the envelope is wrapped for, active, and owned by A's account. Throws VaultError('BINDING_MISMATCH' | …).
 */
export function trustedBindingForUnlock(startupState, credentialRecord, { ownerHex41 }) {
  if (!startupState?.bindingTrusted || !startupState.trustedBinding) {
    throw new VaultError('VAULT_LOCKED', 'vault binding was not trusted at startup');
  }
  const { trustedBinding } = startupState;
  if (!credentialRecord || credentialRecord.credentialId !== trustedBinding.credentialId) {
    throw new VaultError('CREDENTIAL_NOT_BOUND', 'this credential has no wrapped key in the vault');
  }
  if (credentialRecord.revoked || credentialRecord.userDisabled) throw new VaultError('CREDENTIAL_INACTIVE', 'credential is revoked or its user is disabled');
  if (credentialRecord.ownerHex41 !== ownerHex41) throw new VaultError('CREDENTIAL_OWNER_MISMATCH', "credential does not belong to A's account");
  return { ...trustedBinding };
}
