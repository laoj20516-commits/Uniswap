/**
 * Single primary authenticator Passkey registration for SyncAccount v1.1 create drafts.
 * Authenticators keep the private keys (Windows Hello / security key). This module only
 * accepts browser-returned SPKI + credentialId, writes the create-draft fill file, and
 * never generates or stores a software P-256 private key.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { p256KeyFromSpki } from './passkey-core.mjs';
import { p256SignerIdOf } from './account-core.mjs';
import { root } from './chain.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

export const V11_REGISTRATION_FILE = path.join(root, 'cache', 'nile-passkey-v11-registration.json');
export const V11_PASSKEY_SLOTS = Object.freeze([
  { role: 'primary-windows-hello', authenticator: 'platform (Windows Hello)', attachment: 'platform' },
]);

// Legacy backup records remain readable; they are not required or selected for new accounts.
const LEGACY_BACKUP = {role:'backup-security-key', authenticator:'cross-platform (independent security key)', attachment:'cross-platform'};
const ROLE_OF = Object.fromEntries([...V11_PASSKEY_SLOTS, LEGACY_BACKUP].map((s) => [s.role, s]));

function emptyDoc({ rpId, origin }) {
  return {
    _comment: 'Filled by authenticator ceremonies only. Do not paste an agent-generated software P-256 and call it a backup Passkey.',
    rpId,
    origin,
    passkeys: [],
    updatedAt: null,
  };
}

export function loadV11Registration({ file = V11_REGISTRATION_FILE, rpId, origin } = {}) {
  if (!fs.existsSync(file)) return emptyDoc({ rpId, origin });
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const passkeys = Array.isArray(raw.passkeys) ? raw.passkeys : [];
  return {
    _comment: raw._comment ?? emptyDoc({ rpId, origin })._comment,
    rpId: raw.rpId ?? rpId,
    origin: raw.origin ?? origin,
    passkeys,
    updatedAt: raw.updatedAt ?? null,
  };
}

export function v11RegistrationStatus(doc) {
  const byRole = Object.fromEntries((doc.passkeys ?? []).map((p) => [p.role, p]));
  const slots = V11_PASSKEY_SLOTS.map((s) => ({
    role: s.role,
    authenticator: s.authenticator,
    attachment: s.attachment,
    registered: !!byRole[s.role],
    credentialId: byRole[s.role]?.credentialId ?? null,
    signerId: byRole[s.role]?.signerId ?? null,
    provedAt: byRole[s.role]?.provedAt ?? null,
  }));
  const complete = slots.every((s) => s.registered);
  const primaryProved = !!byRole['primary-windows-hello']?.provedAt;
  const bothProved = ['primary-windows-hello','backup-security-key'].every(role=>!!byRole[role]?.provedAt); // legacy metadata only, never a gate
  return { model:'single-primary-passkey',slots,complete,primaryProved,readyForCreate:complete&&primaryProved,bothProved,requiredCount:1,count:slots.filter(s=>s.registered).length,legacyBackupCount:(doc.passkeys??[]).filter(p=>p.role==='backup-security-key').length,recoveryNotice:'A 是代理授权的恢复控制者；A 可通过 Registry setController / revokeAll 恢复代理授权，不能恢复旧 SyncAccount 控制权或其中资产。',file:path.relative(root,V11_REGISTRATION_FILE) };
}

/** Normalize one authenticator registration record from browser create() output. */
export function normalizeV11PasskeySlot({
  role,
  credentialId,
  spkiBase64url,
  algorithm,
  rpId,
  origin,
  attachment,
}) {
  const meta = ROLE_OF[role];
  if (!meta) throw Error(`unknown Passkey slot ${role}; use primary-windows-hello or backup-security-key`);
  if (Number(algorithm) !== -7) throw Error('passkey algorithm is not ES256 (P-256)');
  if (!/^[A-Za-z0-9_-]{16,1366}$/.test(String(credentialId ?? ''))) throw Error('credentialId must be base64url');
  if (attachment && attachment !== meta.attachment) {
    throw Error(`${role} expects authenticatorAttachment=${meta.attachment}, got ${attachment}`);
  }
  const spki = Buffer.from(String(spkiBase64url ?? ''), 'base64url');
  const { qx, qy } = p256KeyFromSpki(spki.toString('hex'));
  const signerId = p256SignerIdOf(ethers, { qx, qy });
  return {
    role: meta.role,
    authenticator: meta.authenticator,
    attachment: meta.attachment,
    credentialId: String(credentialId),
    qx,
    qy,
    signerId,
    rpId,
    origins: [origin],
    spkiHex: spki.toString('hex'),
    registeredAt: new Date().toISOString(),
    provedAt: null,
  };
}

export function upsertV11PasskeySlot(doc, slot) {
  const others = (doc.passkeys ?? []).filter((p) => p.role !== slot.role);
  if (others.some((p) => p.signerId === slot.signerId)) throw Error('this public key is already registered in the other slot');
  if (others.some((p) => p.credentialId === slot.credentialId)) throw Error('this credentialId is already registered in the other slot');
  return {
    ...doc,
    rpId: slot.rpId,
    origin: slot.origins[0],
    passkeys: [...others, slot].sort((a, b) => (
      Object.keys(ROLE_OF).indexOf(a.role) - Object.keys(ROLE_OF).indexOf(b.role)
    )),
    updatedAt: new Date().toISOString(),
  };
}

export function markV11PasskeyProved(doc, { role, credentialId }) {
  const passkeys = (doc.passkeys ?? []).map((p) => {
    if (p.role !== role) return p;
    if (p.credentialId !== credentialId) throw Error('prove assertion is from another credential for this slot');
    return { ...p, provedAt: new Date().toISOString() };
  });
  if (!passkeys.some((p) => p.role === role)) throw Error(`slot ${role} is not registered`);
  return { ...doc, passkeys, updatedAt: new Date().toISOString() };
}

export function clearV11PasskeySlot(doc, role) {
  if (role && !ROLE_OF[role]) throw Error(`unknown Passkey slot ${role}`);
  return {
    ...doc,
    passkeys: role ? (doc.passkeys ?? []).filter((p) => p.role !== role) : [],
    updatedAt: new Date().toISOString(),
  };
}

/** Persist fill file consumed by nile-account-v11-create-draft.mjs --fill. Drops spkiHex from disk. */
export function writeV11RegistrationFill(doc, { file = V11_REGISTRATION_FILE } = {}) {
  const out = {
    _comment: doc._comment,
    rpId: doc.rpId,
    origin: doc.origin,
    updatedAt: doc.updatedAt,
    passkeys: (doc.passkeys ?? []).map(({ role, authenticator, attachment, credentialId, qx, qy, signerId, rpId, origins, registeredAt, provedAt }) => ({
      role, authenticator, attachment, credentialId, qx, qy, signerId, rpId, origins, registeredAt, provedAt,
    })),
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
  return { file: path.relative(root, file), status: v11RegistrationStatus({ ...doc, passkeys: out.passkeys }) };
}

/** Select only the proved primary for v1.1 creation; legacy backups never become signers implicitly. */
export function primaryV11ForCreate(doc) {
  const primary=(doc?.passkeys??[]).filter(p=>p.role==='primary-windows-hello');
  if(primary.length!==1)throw Error('exactly one primary Windows Hello Passkey is required');
  const p=primary[0];
  if(p.attachment!=='platform')throw Error('primary Passkey must report platform attachment');
  if(typeof p.provedAt!=='string'||!Number.isFinite(Date.parse(p.provedAt)))throw Error('primary Passkey must complete a real UV prove before create');
  if(typeof p.credentialId!=='string'||!/^[A-Za-z0-9_-]{16,1366}$/.test(p.credentialId))throw Error('primary credentialId is invalid');
  return [p];
}
/** Reconstruct PUBLIC SPKI, allowing prove after a server restart without re-registering credentials. */
export function v11SlotSpki(slot) {
  if(!/^0x[0-9a-fA-F]{64}$/.test(slot?.qx??'')||!/^0x[0-9a-fA-F]{64}$/.test(slot?.qy??''))throw Error('registered public key is invalid');
  return '3059301306072a8648ce3d020106082a8648ce3d03010703420004'+slot.qx.slice(2)+slot.qy.slice(2);
}
