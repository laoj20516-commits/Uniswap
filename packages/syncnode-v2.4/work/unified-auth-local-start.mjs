import {createHash, randomBytes} from 'node:crypto';
import {closeSync, existsSync, openSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {defaultAcl, ensurePrivateDir} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const acl = defaultAcl();
const localOrigin = 'https://localhost:8826';
const origin = process.env.SYNCNODE_AUTH_CANDIDATE_ORIGIN || localOrigin;
const parsedOrigin = new URL(origin);
if (parsedOrigin.protocol !== 'https:' || parsedOrigin.origin !== origin ||
    parsedOrigin.hostname.replace(/\.$/, '') === 'syncnode.tail99c1b6.ts.net') {
  throw Error('Use an exact HTTPS origin with a hostname separate from the public PWA');
}
const suffix = origin === localOrigin ? '' : '-' + createHash('sha256').update(origin).digest('hex').slice(0, 16);
const dataDir = ensurePrivateDir(path.join(process.env.LOCALAPPDATA, 'SyncNode', 'unified-auth-candidate-8826' + suffix), {acl, repoRoot});
for (const [key, name] of [['SYNCNODE_AUTH_ENROLLMENT_FILE', 'enrollment.key'], ['SYNCNODE_AUTH_HMAC_FILE', 'hmac.key']]) {
  const target = path.join(dataDir, name);
  if (!existsSync(target)) {
    closeSync(openSync(target, 'wx', 0o600));
    acl.restrict(target);
    writeFileSync(target, randomBytes(32).toString('base64url'));
  }
  process.env[key] = target;
}
const config = path.join(dataDir, 'candidate.json');
if (!existsSync(config)) writeFileSync(config, JSON.stringify({
  origin,
  listenPort: 8826,
  signerDir: path.join(dataDir, 'test-signer'),
  dataDir,
  autoBindOwner: false,
  liveNile: false,
}), {flag: 'wx', mode: 0o600});
Object.assign(process.env, {
  V25_CONFIG: config,
  V25_BIND: '127.0.0.1',
  V25_ALLOW_BROADCAST: 'false',
  V25_WALLET_CLI: '0',
  V25_TRONLINK_CLI: '0',
  R536_E2E_EVIDENCE_FILE: path.join(dataDir, 'candidate-e2e-evidence.json'),
  SYNCNODE_UNIFIED_AUTH: '1',
  SYNCNODE_R548_NILE: '0',
  SYNCNODE_R548_BROADCAST: '0',
  SYNCNODE_R563_DATA: path.join(dataDir, 'r563'),
  SYNCNODE_SHORTCUTS_TOKEN: '',
  SYNCNODE_WALLET_SESSION_DB: path.join(dataDir, 'wallet-sessions.sqlite'),
  R546_SHORTCUTS_STORE: path.join(dataDir, 'shortcuts.json'),
  SYNCNODE_ICTRL_ANNOUNCE_STORE: path.join(dataDir, 'announcements.json'),
  SYNCNODE_R548_STORE: path.join(dataDir, 'r548.json'),
});
await import('../server/v25-main.mjs');
