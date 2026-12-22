// Local-wallet configuration in ../tron-policy/.env: a line-preserving parser that reads values exactly like
// chain.mjs readEnvValue (first `NAME=value` line, one pair of matching quotes stripped), conflict detection, minimal
// edits, and an atomic replace that refuses when the file changed since it was read. Never logs or returns the
// value of NILE_LOCAL_WALLET_OWNER_KEY.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';

export const ENV_OWNER = 'NILE_LOCAL_WALLET_OWNER';
export const ENV_KEY = 'NILE_LOCAL_WALLET_OWNER_KEY';
export const ENV_KEY_FILE = 'NILE_LOCAL_WALLET_OWNER_KEY_FILE';
export const ENV_VAULT_FILE = 'NILE_LOCAL_WALLET_VAULT_FILE';
export const ENV_VAULT_ID = 'NILE_LOCAL_WALLET_VAULT_ID';
/** Absolute path to a TronLink keyring ciphertext snapshot (no password / no plaintext). Mutually exclusive with ENV/FILE/VAULT. */
export const ENV_TRONLINK_KEYRING_FILE = 'NILE_LOCAL_WALLET_TRONLINK_KEYRING_FILE';
export const LOCAL_WALLET_ENV_NAMES = Object.freeze([
  ENV_OWNER, ENV_KEY, ENV_KEY_FILE, ENV_VAULT_FILE, ENV_VAULT_ID, ENV_TRONLINK_KEYRING_FILE,
]);
/** Each name selects one key source; defining more than one (even with an empty value) is a conflict. */
export const KEY_SOURCE_BY_ENV = Object.freeze({
  [ENV_KEY]: 'ENV',
  [ENV_KEY_FILE]: 'FILE',
  [ENV_VAULT_FILE]: 'VAULT',
  [ENV_TRONLINK_KEYRING_FILE]: 'TRONLINK',
});
export const VAULT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** Same shape readEnvValue matches; `export NAME=` is also a definition for dotenv, so it counts for conflicts. */
const DEFINITION = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/;
const READ_ENV_DEFINITION = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/;

export class LocalWalletConfigError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'LocalWalletConfigError';
    this.code = code;
    this.details = details;
  }
}

export const sha256Hex = (bytes) => createHash('sha256').update(bytes).digest('hex');

/**
 * Split .env text into lines, keeping the BOM, the dominant line ending and whether the file ends with one.
 * Each line records the definition it carries (if any) without interpreting escapes.
 */
export function parseEnvDocument(text) {
  const source = String(text ?? '');
  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : '';
  const body = bom ? source.slice(1) : source;
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  const trailingEol = body.length > 0 && /\r?\n$/.test(body);
  const rawLines = body.length === 0 ? [] : body.replace(/\r?\n$/, '').split(/\r?\n/);
  const lines = rawLines.map((raw, index) => {
    const m = raw.match(DEFINITION);
    if (!m) return { index, raw, name: null, value: null, readable: false };
    const readable = READ_ENV_DEFINITION.test(raw);
    return { index, raw, name: m[1], value: m[2].replace(/^(['"])(.*)\1$/, '$2'), readable };
  });
  return { bom, eol, trailingEol, lines };
}

export const renderEnvDocument = (doc) =>
  doc.bom + doc.lines.map((l) => l.raw).join(doc.eol) + (doc.trailingEol && doc.lines.length ? doc.eol : '');

export const definitionsOf = (doc, name) => doc.lines.filter((l) => l.name === name);

/**
 * What the local-wallet configuration says, plus every problem that must stop the service from picking a key.
 * ENV / FILE / VAULT / TRONLINK are strictly exclusive: a defined name counts even when its value is empty, more than
 * one defined source is a conflict, and on any conflict `keySource` is null (nothing is chosen, nothing falls back).
 * The raw key value (ENV_KEY) is reported only as present / absent.
 */
export function resolveLocalWalletConfig(text) {
  const doc = parseEnvDocument(text);
  const problems = [];
  const one = (name) => {
    const defs = definitionsOf(doc, name);
    if (defs.length > 1) {
      problems.push({ code: 'ENV_DUPLICATE', name, lines: defs.map((d) => d.index + 1), message: `${name} 定义了 ${defs.length} 次（第 ${defs.map((d) => d.index + 1).join('、')} 行）；只能保留一个` });
    }
    const def = defs[0] ?? null;
    if (def && !def.readable) {
      problems.push({ code: 'ENV_EXPORT_SYNTAX', name, lines: [def.index + 1], message: `${name} 使用了 export 前缀（第 ${def.index + 1} 行）；服务不按这种写法读取` });
    }
    return def;
  };
  const valueOf = (def) => def?.value?.trim() || null;
  const ownerDef = one(ENV_OWNER);
  const defs = Object.fromEntries(Object.keys(KEY_SOURCE_BY_ENV).map((name) => [name, one(name)]));
  const vaultIdDef = one(ENV_VAULT_ID);

  for (const [name, def] of [...Object.entries(defs), [ENV_VAULT_ID, vaultIdDef]]) {
    if (def && !valueOf(def)) {
      problems.push({ code: 'ENV_EMPTY', name, lines: [def.index + 1], message: `${name} 已定义但值为空（第 ${def.index + 1} 行）；空值不视为未配置，请删除该行或填写值` });
    }
  }
  const defined = Object.entries(defs).filter(([, def]) => def);
  if (defined.length > 1) {
    const names = defined.map(([name]) => name);
    const lines = defined.map(([, def]) => def.index + 1);
    problems.push({ code: 'KEY_SOURCE_CONFLICT', name: names.join(' + '), lines, message: `${names.join('、')} 同时定义（第 ${lines.join('、')} 行）；密钥来源只能有一个，不会自动选择或回退` });
  }

  const owner = valueOf(ownerDef);
  const envKeyPresent = !!valueOf(defs[ENV_KEY]);
  const keyFile = valueOf(defs[ENV_KEY_FILE]);
  const vaultFile = valueOf(defs[ENV_VAULT_FILE]);
  const vaultId = valueOf(vaultIdDef);
  const tronlinkKeyringFile = valueOf(defs[ENV_TRONLINK_KEYRING_FILE]);
  if ((envKeyPresent || keyFile || vaultFile || tronlinkKeyringFile) && !owner) {
    problems.push({ code: 'OWNER_MISSING', name: ENV_OWNER, lines: [], message: `已配置密钥来源，但缺少 ${ENV_OWNER}` });
  }
  if (keyFile && !path.isAbsolute(keyFile)) {
    problems.push({ code: 'KEY_FILE_NOT_ABSOLUTE', name: ENV_KEY_FILE, lines: [defs[ENV_KEY_FILE].index + 1], message: `${ENV_KEY_FILE} 必须是绝对路径` });
  }
  if (vaultFile && !path.isAbsolute(vaultFile)) {
    problems.push({ code: 'VAULT_FILE_NOT_ABSOLUTE', name: ENV_VAULT_FILE, lines: [defs[ENV_VAULT_FILE].index + 1], message: `${ENV_VAULT_FILE} 必须是绝对路径` });
  }
  if (tronlinkKeyringFile && !path.isAbsolute(tronlinkKeyringFile)) {
    problems.push({
      code: 'TRONLINK_FILE_NOT_ABSOLUTE',
      name: ENV_TRONLINK_KEYRING_FILE,
      lines: [defs[ENV_TRONLINK_KEYRING_FILE].index + 1],
      message: `${ENV_TRONLINK_KEYRING_FILE} 必须是绝对路径`,
    });
  }
  if (defs[ENV_VAULT_FILE] && !vaultIdDef) {
    problems.push({ code: 'VAULT_ID_MISSING', name: ENV_VAULT_ID, lines: [], message: `使用加密金库时必须配置 ${ENV_VAULT_ID}（可信的金库标识，不从信封读取）` });
  }
  if (vaultIdDef && !defs[ENV_VAULT_FILE]) {
    problems.push({ code: 'VAULT_ID_WITHOUT_VAULT', name: ENV_VAULT_ID, lines: [vaultIdDef.index + 1], message: `${ENV_VAULT_ID} 只能与 ${ENV_VAULT_FILE} 一起使用（第 ${vaultIdDef.index + 1} 行）` });
  }
  if (vaultId && !VAULT_ID_PATTERN.test(vaultId)) {
    problems.push({ code: 'VAULT_ID_FORMAT', name: ENV_VAULT_ID, lines: [vaultIdDef.index + 1], message: `${ENV_VAULT_ID} 只能包含字母、数字、点、下划线和连字符（1–64 位）` });
  }

  const sourceProblem = problems.some((p) => ['KEY_SOURCE_CONFLICT', 'ENV_EMPTY', 'ENV_DUPLICATE'].includes(p.code) && p.name !== ENV_OWNER);
  const keySource = !sourceProblem && defined.length === 1 ? KEY_SOURCE_BY_ENV[defined[0][0]] : null;
  return {
    owner,
    keyFile,
    envKeyPresent,
    vaultFile,
    vaultId,
    tronlinkKeyringFile,
    keySource,
    definedKeySources: defined.map(([name]) => KEY_SOURCE_BY_ENV[name]),
    anyConfigured: !!(owner || defined.length || vaultIdDef),
    complete: !!(owner && keySource) && problems.length === 0,
    problems,
  };
}

/**
 * Double-quoted, forward-slash value that readEnvValue and dotenv parse to the same string. Characters that either
 * parser could interpret (quotes, `$`, `#`, backslash after normalising, control characters) are refused.
 */
export function formatEnvPathValue(filePath) {
  const p = String(filePath ?? '').replace(/\\/g, '/');
  if (!p || !path.isAbsolute(p)) throw new LocalWalletConfigError('ENV_PATH_INVALID', '密钥文件路径必须是绝对路径');
  if (/["'`$#]|[\u0000-\u001f\u007f]/.test(p)) {
    throw new LocalWalletConfigError('ENV_PATH_INVALID', '密钥文件路径含有 .env 无法安全表示的字符（引号、$、#、控制字符）');
  }
  return `"${p}"`;
}

/**
 * Minimal edit: each `set` name ends with exactly one definition carrying the new value. Missing → appended at the
 * end; same value → untouched; a different existing value → refused unless the name is in `allowReplace`; duplicates
 * → refused. Every other line is kept byte for byte.
 */
export function planEnvUpdate(text, { set = {}, allowReplace = [] } = {}) {
  const doc = parseEnvDocument(text);
  const before = doc.lines.map((l) => l.raw);
  const touched = new Set();
  for (const [name, rendered] of Object.entries(set)) {
    const defs = definitionsOf(doc, name);
    if (defs.length > 1) throw new LocalWalletConfigError('ENV_DUPLICATE', `${name} 在 .env 中定义了多次；请先手动保留一个`, { name });
    const wanted = rendered.replace(/^(['"])(.*)\1$/, '$2');
    if (defs.length === 1) {
      const def = defs[0];
      if (!def.readable) throw new LocalWalletConfigError('ENV_EXPORT_SYNTAX', `${name} 使用了 export 前缀；请先手动改为 NAME=value`, { name });
      if (def.value.trim() === wanted) continue;
      if (!allowReplace.includes(name)) {
        throw new LocalWalletConfigError('ENV_VALUE_DIFFERS', `${name} 已有不同的值；不会覆盖（更换资产账户或密钥位置需走独立流程）`, { name });
      }
      doc.lines[def.index] = { ...def, raw: `${name}=${rendered}`, value: wanted };
      touched.add(def.index);
      continue;
    }
    const index = doc.lines.length;
    doc.lines.push({ index, raw: `${name}=${rendered}`, name, value: wanted, readable: true });
    touched.add(index);
  }
  if (touched.size && doc.lines.length) doc.trailingEol = true;
  const nextText = renderEnvDocument(doc);
  return { text: nextText, changed: touched.size > 0, touched: [...touched], before };
}

/** The new text must keep untouched lines, and each `set` name must read back (readEnvValue rules) to its value. */
export function verifyEnvUpdate(beforeText, afterText, set, readValue) {
  const before = parseEnvDocument(beforeText).lines.map((l) => l.raw);
  const afterDoc = parseEnvDocument(afterText);
  for (const [i, raw] of before.entries()) {
    const now = afterDoc.lines[i]?.raw;
    const isTarget = afterDoc.lines[i]?.name && Object.prototype.hasOwnProperty.call(set, afterDoc.lines[i].name);
    if (now !== raw && !isTarget) throw new LocalWalletConfigError('ENV_VERIFY_FAILED', `.env 第 ${i + 1} 行在更新中被意外改动`);
  }
  for (const [name, rendered] of Object.entries(set)) {
    const wanted = rendered.replace(/^(['"])(.*)\1$/, '$2');
    if (definitionsOf(afterDoc, name).length !== 1) throw new LocalWalletConfigError('ENV_VERIFY_FAILED', `${name} 更新后不是唯一定义`);
    const got = readValue(afterText, name);
    if (got !== wanted) throw new LocalWalletConfigError('ENV_VERIFY_FAILED', `${name} 更新后读回的值与预期不一致`);
  }
}

/** readEnvValue semantics on in-memory text (first matching line, matching quotes stripped). */
export function readEnvText(text, name) {
  for (const line of String(text ?? '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = line.match(READ_ENV_DEFINITION);
    if (m && m[1] === name) return m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return null;
}

const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Atomically replace `file` with `nextText` when its current bytes still hash to `expectedSha256`.
 * The temp file is created exclusively, restricted with `restrict(tempPath)` before any content is written (it holds
 * every other secret in the file), verified with `verify(tempText)`, and removed on any failure.
 */
export function writeEnvAtomically({ file, expectedSha256, nextText, restrict, verify, renameRetries = 8 }) {
  const read = () => (fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0));
  if (sha256Hex(read()) !== expectedSha256) {
    throw new LocalWalletConfigError('ENV_CHANGED', '.env 在读取后已被其他程序修改；请重新运行，工具会重新读取并生成更新');
  }
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.lw-tmp-${randomBytes(6).toString('hex')}`);
  let fd = null;
  try {
    fd = fs.openSync(tmp, 'wx', 0o600);
    fs.closeSync(fd);
    fd = null;
    if (restrict) restrict(tmp);
    fd = fs.openSync(tmp, 'r+');
    fs.writeSync(fd, Buffer.from(nextText, 'utf8'));
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    const written = fs.readFileSync(tmp, 'utf8');
    if (written !== nextText) throw new LocalWalletConfigError('ENV_VERIFY_FAILED', '临时 .env 回读内容不一致');
    if (verify) verify(written);
    // Re-checked before every attempt: an editor may save while a locked rename is being retried. This narrows the
    // race window; it is not an exclusive lock against other writers.
    for (let attempt = 0; ; attempt += 1) {
      if (sha256Hex(read()) !== expectedSha256) {
        throw new LocalWalletConfigError('ENV_CHANGED', '.env 在写入过程中被其他程序修改；未替换，请重新运行');
      }
      try {
        fs.renameSync(tmp, file);
        break;
      } catch (e) {
        if (!['EPERM', 'EBUSY', 'EACCES'].includes(e?.code) || attempt >= renameRetries) {
          throw new LocalWalletConfigError('ENV_WRITE_FAILED', `.env 替换失败（${e?.code ?? 'error'}）；可能被编辑器占用`);
        }
        sleepSync(100);
      }
    }
  } finally {
    if (fd != null) {
      try { fs.closeSync(fd); } catch { /* already closed */ }
    }
    if (fs.existsSync(tmp)) {
      try { fs.unlinkSync(tmp); } catch { /* reported by the caller's next run */ }
    }
  }
}

/** Leftover temp files from an interrupted replace (they may hold other secrets): removed under the setup lease. */
export function removeStaleEnvTemps(file) {
  const dir = path.dirname(file);
  const prefix = `.${path.basename(file)}.lw-tmp-`;
  if (!fs.existsSync(dir)) return 0;
  let removed = 0;
  for (const name of fs.readdirSync(dir)) {
    if (!name.startsWith(prefix)) continue;
    try {
      fs.unlinkSync(path.join(dir, name));
      removed += 1;
    } catch { /* left for the next run */ }
  }
  return removed;
}
