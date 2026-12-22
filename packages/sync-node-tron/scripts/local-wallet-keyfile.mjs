// A's raw private key in a file only the current Windows user can open (not encrypted: protection is the ACL).
// Input normalisation, secp256k1 range check, address derivation and byte-level comparison, path safety (no reparse
// points, not inside a git working tree), ACL restrict + read-back, and an exclusive no-overwrite write.
// Error messages carry a category only — never the key, never what the user typed.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { loadOwnerPrivateKeyHex } from './local-wallet-signer.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

export const KEY_FILE_NAME = 'local-wallet-owner.key';
export const VAULT_FILE_NAME = 'local-wallet-vault.json';
/** Ciphertext + public metadata of a vault setup that passed every check but has not finished committing. */
export const VAULT_STAGING_FILE_NAME = 'local-wallet-vault.staged.json';
export const SECP256K1_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

export class LocalWalletSetupError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'LocalWalletSetupError';
    this.code = code;
  }
}
const fail = (code, message) => { throw new LocalWalletSetupError(code, message); };

/** Trim surrounding whitespace and an optional 0x; exactly 64 hex characters; 1 <= k < n. Returns lowercase hex. */
export function normalizePrivateKeyInput(input) {
  const s = String(input ?? '').trim().replace(/^0x/i, '');
  if (!/^[0-9a-fA-F]{64}$/.test(s)) fail('KEY_FORMAT', '私钥格式不正确：需要 64 个十六进制字符（可带 0x 前缀）');
  const k = BigInt('0x' + s);
  if (k === 0n || k >= SECP256K1_N) fail('KEY_RANGE', '私钥数值不在 secp256k1 有效范围内');
  return s.toLowerCase();
}

/** 0x41 || keccak256(uncompressed pubkey)[12:], as hex41. */
export function deriveOwnerHex41(privateKeyHex) {
  const key = new ethers.SigningKey('0x' + privateKeyHex);
  return '41' + ethers.computeAddress(key.publicKey).slice(2).toLowerCase();
}

const B58_LEN = 25;
/** 21 address bytes from base58check (checksum verified) or 41-prefixed hex; anything else is refused. */
export function addressBytes(text) {
  const s = String(text ?? '').trim();
  if (/^(0x)?41[0-9a-fA-F]{40}$/.test(s)) return Buffer.from(s.replace(/^0x/i, ''), 'hex');
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(s)) fail('ADDRESS_FORMAT', 'A 的地址格式不正确（需要 T 开头的 base58 地址）');
  let raw;
  try {
    raw = Buffer.from(ethers.toBeHex(ethers.decodeBase58(s), B58_LEN).slice(2), 'hex');
  } catch {
    fail('ADDRESS_FORMAT', 'A 的地址格式不正确');
  }
  const body = raw.subarray(0, 21);
  const check = Buffer.from(ethers.sha256(ethers.sha256(body)).slice(2, 10), 'hex');
  if (!check.equals(raw.subarray(21)) || body[0] !== 0x41) fail('ADDRESS_FORMAT', 'A 的地址校验和不正确');
  return body;
}

export function base58FromHex41(hex41) {
  const body = Buffer.from(String(hex41).replace(/^0x/i, ''), 'hex');
  const check = Buffer.from(ethers.sha256(ethers.sha256(body)).slice(2, 10), 'hex');
  return ethers.encodeBase58(Buffer.concat([body, check]));
}

export const maskAddress = (base58) => (base58 && base58.length > 12 ? `${base58.slice(0, 7)}…${base58.slice(-4)}` : String(base58 ?? '—'));

export function defaultKeyDir(env = process.env) {
  const base = env.LOCALAPPDATA || (env.HOME ? path.join(env.HOME, '.local', 'share') : null);
  if (!base) fail('KEY_DIR_UNKNOWN', '无法确定本机私有目录（LOCALAPPDATA 未设置）');
  return path.join(base, 'SyncNodeTron', 'local-wallet');
}

const sameFsPath = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
const isInside = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
};

/**
 * Problems with storing a secret at `target`: any existing component that is a symlink / junction (or whose real
 * path differs from its spelled path), a `.git` in any ancestor, or a location inside `repoRoot` by real path.
 */
export function pathSafetyProblems(target, { repoRoot = null } = {}) {
  const problems = [];
  const resolved = path.resolve(target);
  const chain = [];
  for (let p = resolved; ; p = path.dirname(p)) {
    chain.push(p);
    if (path.dirname(p) === p) break;
  }
  for (const p of chain) {
    if (!fs.existsSync(p)) continue;
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) {
      problems.push({ code: 'REPARSE_POINT', message: `路径中的 ${p} 是符号链接或目录联接` });
      continue;
    }
    // 8.3 short names and case differ from the real spelling without redirecting; a redirect leaves the real parent.
    const parent = path.dirname(p);
    if (parent !== p) {
      const real = fs.realpathSync.native(p);
      if (!sameFsPath(path.dirname(real), fs.realpathSync.native(parent))) {
        problems.push({ code: 'REPARSE_POINT', message: `路径中的 ${p} 实际指向 ${real}` });
      }
    }
    if (p !== resolved && fs.existsSync(path.join(p, '.git'))) {
      problems.push({ code: 'INSIDE_GIT_REPO', message: `${p} 是 Git 工作区，密钥不能放在这里` });
    }
  }
  if (repoRoot && fs.existsSync(repoRoot)) {
    const realRepo = fs.realpathSync.native(repoRoot);
    let existing = resolved;
    while (!fs.existsSync(existing)) existing = path.dirname(existing);
    const realTarget = path.join(fs.realpathSync.native(existing), path.relative(existing, resolved));
    if (isInside(process.platform === 'win32' ? realTarget.toLowerCase() : realTarget, process.platform === 'win32' ? realRepo.toLowerCase() : realRepo)) {
      problems.push({ code: 'INSIDE_REPO', message: '密钥不能放在仓库目录内' });
    }
  }
  return problems;
}

// ---------------------------------------------------------------- ACL

const PS_ACL = `
$ErrorActionPreference = 'Stop'
# Use the module from this Windows PowerShell installation even when launched from PowerShell 7.
Import-Module (Join-Path $PSHOME 'Modules/Microsoft.PowerShell.Security/Microsoft.PowerShell.Security.psd1')
$p = $env:LW_ACL_TARGET
$me = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$removed = @()
if ($env:LW_ACL_MODE -eq 'restrict') {
  $before = Get-Acl -LiteralPath $p
  $removed = @($before.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]) |
    Where-Object { $_.IdentityReference.Value -ne $me.Value -or $_.AccessControlType -ne 'Allow' -or $_.IsInherited } |
    ForEach-Object { $_.IdentityReference.Value })
  $isDir = (Get-Item -LiteralPath $p -Force).PSIsContainer
  if ($isDir) { $acl = New-Object System.Security.AccessControl.DirectorySecurity } else { $acl = New-Object System.Security.AccessControl.FileSecurity }
  $acl.SetOwner($me)
  $acl.SetAccessRuleProtection($true, $false)
  if ($isDir) { $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($me, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow') }
  else { $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($me, 'FullControl', 'Allow') }
  $acl.AddAccessRule($rule)
  Set-Acl -LiteralPath $p -AclObject $acl
}
$after = Get-Acl -LiteralPath $p
$rules = @($after.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]) | ForEach-Object {
  [pscustomobject]@{ sid = $_.IdentityReference.Value; type = [string]$_.AccessControlType; inherited = [bool]$_.IsInherited } })
[pscustomobject]@{
  me = $me.Value
  owner = $after.GetOwner([System.Security.Principal.SecurityIdentifier]).Value
  protected = [bool]$after.AreAccessRulesProtected
  removedCount = $removed.Count
  rules = $rules
} | ConvertTo-Json -Depth 4 -Compress
`;

/** Problems with an ACL snapshot: inheritance on, foreign owner, any rule that is not "Allow, current user, explicit". */
export function aclProblems(info) {
  const problems = [];
  if (!info) return ['无法读取访问控制列表'];
  if (!info.protected) problems.push('继承的权限未关闭');
  if (info.owner !== info.me) problems.push('所有者不是当前用户');
  const rules = Array.isArray(info.rules) ? info.rules : [];
  if (!rules.length) problems.push('没有任何访问规则');
  for (const r of rules) {
    if (r.sid !== info.me) problems.push(`存在其他账户的访问规则（${r.sid}）`);
    else if (r.type !== 'Allow') problems.push('存在拒绝规则');
    else if (r.inherited) problems.push('存在继承的访问规则');
  }
  return [...new Set(problems)];
}

/** Windows: PowerShell Get-Acl / Set-Acl by SID (locale independent). The path goes through the environment. */
export function createWindowsAcl({ run = (env) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS_ACL], { env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }) } = {}) {
  const call = (target, mode) => {
    let out;
    try {
      out = run({ LW_ACL_TARGET: path.resolve(target), LW_ACL_MODE: mode });
    } catch (e) {
      fail('ACL_FAILED', `无法${mode === 'restrict' ? '设置' : '读取'}访问权限（${path.basename(target)}）：${String(e?.stderr ?? e?.message ?? e).split(/\r?\n/)[0].slice(0, 200)}`);
    }
    const info = JSON.parse(String(out).trim());
    return { ...info, rules: Array.isArray(info.rules) ? info.rules : info.rules ? [info.rules] : [] };
  };
  return {
    kind: 'windows-acl',
    restrict(target) {
      const info = call(target, 'restrict');
      const problems = aclProblems(info);
      if (problems.length) fail('ACL_FAILED', `访问权限回读不符合要求（${path.basename(target)}）：${problems.join('；')}`);
      return info;
    },
    inspect(target) {
      const info = call(target, 'inspect');
      return { info, problems: aclProblems(info) };
    },
  };
}

/** POSIX fallback: 0700 / 0600 and owned by this uid. */
export function createPosixAcl() {
  const inspect = (target) => {
    const st = fs.statSync(target);
    const problems = [];
    if ((st.mode & 0o077) !== 0) problems.push('组或其他用户有访问权限');
    if (typeof process.getuid === 'function' && st.uid !== process.getuid()) problems.push('所有者不是当前用户');
    return { info: { mode: st.mode & 0o777 }, problems };
  };
  return {
    kind: 'posix-mode',
    restrict(target) {
      fs.chmodSync(target, fs.statSync(target).isDirectory() ? 0o700 : 0o600);
      const { info, problems } = inspect(target);
      if (problems.length) fail('ACL_FAILED', `访问权限回读不符合要求：${problems.join('；')}`);
      return info;
    },
    inspect,
  };
}

export const defaultAcl = () => (process.platform === 'win32' ? createWindowsAcl() : createPosixAcl());

// ---------------------------------------------------------------- key file

function scrubAndRemove(file) {
  if (!fs.existsSync(file)) return;
  // A temp left between link and unlink is a second name of the final key file: remove the name, keep the bytes.
  if (fs.statSync(file).nlink > 1) {
    try { fs.unlinkSync(file); } catch { /* left for the next run */ }
    return;
  }
  try {
    const size = fs.statSync(file).size;
    const fd = fs.openSync(file, 'r+');
    try {
      fs.writeSync(fd, Buffer.alloc(size, 0), 0, size, 0);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  } catch { /* still unlink below */ }
  try { fs.unlinkSync(file); } catch { /* reported by staleKeyTemps on the next run */ }
}

export const keyTempPrefix = (fileName = KEY_FILE_NAME) => `${fileName}.tmp-`;

export function staleKeyTemps(dir, fileName = KEY_FILE_NAME) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((n) => n.startsWith(keyTempPrefix(fileName))).map((n) => path.join(dir, n));
}

export function removeStaleKeyTemps(dir, fileName = KEY_FILE_NAME) {
  const found = staleKeyTemps(dir, fileName);
  for (const f of found) scrubAndRemove(f);
  return found.length;
}

/** Create (or re-restrict) the private directory: path safety first, then ACL restrict + read-back. */
export function ensurePrivateDir(dir, { acl, repoRoot = null }) {
  const problems = pathSafetyProblems(dir, { repoRoot });
  if (problems.length) fail(problems[0].code, problems.map((p) => p.message).join('；'));
  fs.mkdirSync(dir, { recursive: true });
  const after = pathSafetyProblems(dir, { repoRoot });
  if (after.length) fail(after[0].code, after.map((p) => p.message).join('；'));
  acl.restrict(dir);
  return path.resolve(dir);
}

/**
 * Exclusive write of A's key: restricted dir → empty temp file created with `wx` → ACL restricted and read back →
 * key written + fsync → read back with the service's own loader and re-derived → hard link to the final name (fails
 * with EEXIST, so an existing key file is never replaced) → temp removed. Any failure scrubs and removes the temp.
 */
export function writeKeyFileExclusive({ dir, fileName = KEY_FILE_NAME, privateKeyHex, expectedHex41, acl, repoRoot = null }) {
  const safeDir = ensurePrivateDir(dir, { acl, repoRoot });
  const finalPath = path.join(safeDir, fileName);
  if (fs.existsSync(finalPath)) fail('KEY_FILE_EXISTS', '正式密钥文件已存在；不会覆盖');
  const tmp = path.join(safeDir, `${keyTempPrefix(fileName)}${randomBytes(6).toString('hex')}`);
  let linked = false;
  try {
    fs.closeSync(fs.openSync(tmp, 'wx', 0o600));
    acl.restrict(tmp);
    const fd = fs.openSync(tmp, 'r+');
    try {
      fs.writeSync(fd, Buffer.from(privateKeyHex + '\n', 'utf8'));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    const back = loadOwnerPrivateKeyHex({ keyFile: tmp });
    if (deriveOwnerHex41(back) !== String(expectedHex41).toLowerCase()) fail('KEY_READBACK', '临时密钥文件回读后推导的地址不一致');
    try {
      fs.linkSync(tmp, finalPath);
      linked = true;
    } catch (e) {
      if (e?.code === 'EEXIST') fail('KEY_FILE_EXISTS', '正式密钥文件已存在；不会覆盖');
      fail('KEY_WRITE_FAILED', `无法创建正式密钥文件（${e?.code ?? 'error'}）`);
    }
  } finally {
    // After the hard link the temp name shares the final file's bytes: drop the name only, never scrub it.
    if (linked) {
      try { fs.unlinkSync(tmp); } catch { /* removed by removeStaleKeyTemps on the next setup */ }
    } else {
      scrubAndRemove(tmp);
    }
  }
  const { problems } = acl.inspect(finalPath);
  if (problems.length) fail('ACL_FAILED', `正式密钥文件访问权限不符合要求：${problems.join('；')}`);
  return finalPath;
}
