import {controlStatus,requestControlLock,lockAcknowledged} from './local-wallet-control.mjs';
// Local admin for /local-wallet. Never prints private keys. Run from packages/sync-node-tron:
//   yarn tron:local-wallet-admin setup-web       open a one-time http://localhost page to import A (preferred)
//   yarn tron:local-wallet-admin setup-vault     one-time http://localhost page: encrypt A into a passkey-PRF vault (stays locked)
//   yarn tron:local-wallet-admin tronlink-verify --profile "Profile 29" --owner <A>
//                                                read-only: copy TronLink's current keyring (Chrome closed), unlock it with
//                                                the password typed on a one-time local page, check A; saves nothing
//   yarn tron:local-wallet-admin tronlink-import --instance <name> --profile "Profile 29" --owner <A>
//                                                same unlock check, then user confirms → write ciphertext snapshot + OWNER;
//                                                stays locked; never saves the password; mutually exclusive key source
//   yarn tron:local-wallet-admin tronlink-reimport --instance <name> --profile "Profile 29" --owner <A>
//                                                explicit re-import (e.g. TronLink password changed): same A only, same
//                                                unlock check + confirm, then atomically replace the snapshot; a running
//                                                service locks on the change and must be restarted
//   yarn tron:local-wallet-admin setup           terminal fallback / resume-repair (key typed hidden twice)
//   yarn tron:local-wallet-admin check           read-only: config, key file, permissions, address, Nile owner, users
//   yarn tron:local-wallet-admin status          users / init token / pause flag (database only)
//   yarn tron:local-wallet-admin provenance --txid <txID>
//                                                read-only: the local signing record of one transaction (run, unlock,
//                                                ciphertext / config versions, times, consistency); local audit only
//   yarn tron:local-wallet-admin migrate --instance <name>
//                                                add the key-provenance audit tables to an existing test-instance database
//                                                (schema only: no run, unlock or signing records; default instance refused)
//   yarn tron:local-wallet-admin pause-signing
//   yarn tron:local-wallet-admin resume-signing  only when check passes and the admin user exists
// Every command accepts `--instance <name>`: an isolated test instance (local-wallet-instance.mjs) with its own A config,
// key directory, database, init token and progress file; only the shared Nile settings are read from ../tron-policy/.env.
// setup / setup-web do not activate accounts, move assets, delegate resources or broadcast. Mainnet NOT APPROVED.
import { prepareChromeForImport } from './local-wallet-chrome-exit.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openSponsorStore } from './resource-sponsor-store.mjs';
import { buildTxProvenanceReport, formatTxProvenanceLines } from './local-wallet-provenance.mjs';
import { openLocalWalletStore } from './local-wallet-store.mjs';
import { NILE_HOST, createChain, readEnvValue, root } from './chain.mjs';
import { NILE } from './gov-core.mjs';
import { addressBytes, base58FromHex41, defaultAcl, LocalWalletSetupError, maskAddress } from './local-wallet-keyfile.mjs';
import { ENV_OWNER, LocalWalletConfigError, readEnvText } from './local-wallet-config.mjs';
import {
  assessTronlinkImportGate,
  assessTronlinkReplaceGate,
  commitTronlinkImport,
  commitTronlinkReplace,
} from './local-wallet-tronlink-import.mjs';
import { countChromeProcesses, defaultChromeUserDataDir, loadTronlinkKeyringSnapshot } from './local-wallet-tronlink-source.mjs';
import { startTronlinkVerifyWeb } from './local-wallet-tronlink-verify-web.mjs';
import { formatCheckLines, inspectLocalWalletIdentity, readDbSnapshot, runSetup } from './local-wallet-setup.mjs';
import { openSystemBrowser, startSetupWeb } from './local-wallet-setup-web.mjs';
import { startSetupVaultWeb } from './local-wallet-setup-vault-web.mjs';
import {
  DEFAULT_PORT, instanceOwnerConfigProblems, migrateInstanceProvenanceSchema, parseAdminArgs, resolveInstancePaths,
} from './local-wallet-instance.mjs';

let cmd;
let flags;
let options;
let paths;
try {
  let instance;
  ({ cmd, instance, flags, options } = parseAdminArgs(process.argv.slice(2)));
  paths = resolveInstancePaths({ root, instance });
} catch (e) {
  console.error(`失败［${e.code ?? 'ARGS'}］：${e.message}`);
  process.exit(2);
}
const ENV_FILE = paths.ownerEnvFile;
const SHARED_ENV_FILE = paths.sharedEnvFile;
const REPO_ROOT = paths.repoRoot;
const DB_FILE = paths.dbFile;
const INIT_FILE = paths.initTokenFile;
const PROGRESS_FILE = paths.progressFile;
const KEY_DIR = paths.keyDir;
const instanceArg = paths.instance ? ` --instance ${paths.instance}` : '';
const shownPath = (file) => (path.relative(root, file).startsWith('..') ? file : path.relative(root, file));

const nextStepLines = () => (paths.instance
  ? [
    `\n下一步：启动测试实例 node scripts/nile-passkey-server.mjs${instanceArg} --port <端口，例如 8793>（先不加 --enable-broadcast），`,
    `打开 http://localhost:<端口>/local-wallet，使用初始化凭证文件 ${shownPath(INIT_FILE)} 中的一次性凭证注册管理员通行密钥。`,
  ]
  : [
    `\n下一步：重启 ${DEFAULT_PORT}（--enable-broadcast 仅在需要广播时添加），打开 http://localhost:${DEFAULT_PORT}/local-wallet，`,
    `使用初始化凭证文件 ${shownPath(INIT_FILE)} 中的一次性凭证注册管理员通行密钥。`,
  ]);

const chainFor = () => {
  const apiKey = readEnvValue(SHARED_ENV_FILE, 'TRONGRID_API_KEY');
  return createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers: apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {} });
};

function openStores(file) {
  const sponsor = openSponsorStore({ file });
  const lw = openLocalWalletStore({ db: sponsor.db, tx: (w) => sponsor.tx(w) });
  return { lw, close: () => sponsor.close() };
}

/** Prompt on stderr; raw-mode read so nothing typed is echoed. Requires an interactive terminal. */
function hiddenLine(question) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    process.stderr.write(question);
    const chars = [];
    const done = (err) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
      process.stderr.write('\n');
      if (err) reject(err);
      else resolve(chars.join(''));
    };
    const onData = (buf) => {
      for (const ch of buf.toString('utf8')) {
        if (ch === '\u0003') return done(new LocalWalletSetupError('ABORTED', '已取消'));
        if (ch === '\r' || ch === '\n') return done();
        if (ch === '\u007f' || ch === '\b') chars.pop();
        else if (ch >= ' ') chars.push(ch);
      }
      return undefined;
    };
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  });
}

function visibleLine(question) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stderr.write(question);
    let acc = '';
    const onData = (buf) => {
      acc += buf.toString('utf8');
      const i = acc.search(/\r?\n/);
      if (i >= 0) {
        stdin.removeListener('data', onData);
        stdin.pause();
        resolve(acc.slice(0, i));
      }
    };
    stdin.resume();
    stdin.on('data', onData);
  });
}

async function probeService() {
  if (paths.instance) return null;
  try {
    const r = await fetch(`http://localhost:${DEFAULT_PORT}/local-wallet/config.json`, { signal: AbortSignal.timeout(1500) });
    return { localWallet: r.status === 200 ? 'enabled' : 'disabled' };
  } catch {
    return null;
  }
}

const readOwnerEnv = () => (fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : '');

async function check() {
  const { report } = await inspectLocalWalletIdentity({
    envFile: ENV_FILE, repoRoot: REPO_ROOT, dbFile: DB_FILE, chain: chainFor(), expectedChainId: NILE.chainId,
    acl: defaultAcl(), initTokenFile: INIT_FILE,
  });
  const instanceProblems = instanceOwnerConfigProblems(paths, readOwnerEnv());
  if (instanceProblems.length) {
    report.configProblems.push(...instanceProblems);
    report.ok = false;
    report.ready = false;
  }
  return report;
}

/** Which files this command reads and writes (paths only, no contents). */
const instanceLines = () => (paths.instance
  ? [
    `实例：${paths.instance}（测试实例，不读写正式环境的 A 配置、密钥目录或数据库）`,
    `实例目录：${paths.dir}`,
    `A 配置：${ENV_FILE}`,
    `密钥目录：${KEY_DIR}`,
    `数据库：${DB_FILE}`,
    `共享设置（只读 Nile 节点）：${SHARED_ENV_FILE}`,
  ]
  : [`实例：默认（A 配置 ${shownPath(ENV_FILE)}，数据库 ${shownPath(DB_FILE)}）`]);

try {
  if (paths.instance && (cmd === 'setup-web' || cmd === 'setup' || cmd === 'setup-vault')) fs.mkdirSync(paths.dir, { recursive: true });
  if (cmd === 'setup-web') {
    console.log(instanceLines().join('\n'));
    console.log('本机网页设置：地址为 http://localhost:<端口>（只监听本机回环，不对局域网开放），一次性导入现有钱包 A（Nile）。');
    console.log('不会激活账户、转入资产、委托资源或广播。日常 /local-wallet 不接收私钥。');
    const noBrowser = flags.has('--no-browser');
    const session = await startSetupWeb({
      envFile: ENV_FILE, repoRoot: REPO_ROOT, dbFile: DB_FILE, progressFile: PROGRESS_FILE, keyDir: KEY_DIR,
      chain: chainFor(), expectedChainId: NILE.chainId, acl: defaultAcl(), openStores,
      openBrowser: noBrowser ? null : openSystemBrowser,
    });
    console.log('请在本机浏览器打开下面这条完整链接（必须包含 #token=…；只打开 /setup 或刷新页面都会缺少凭证）：');
    console.log(session.url);
    console.log('凭证读取后会从地址栏移除；有效期内可重新粘贴这条完整链接。不要把这条链接发给任何人。');
    if (noBrowser) console.log('已跳过自动打开浏览器（--no-browser）。');
    console.log('完成后本进程会自行退出并释放身份租约。按 Ctrl+C 可取消。');
    const onSig = () => { session.close().catch(() => {}); };
    process.once('SIGINT', onSig);
    process.once('SIGTERM', onSig);
    const result = await session.done;
    process.off('SIGINT', onSig);
    process.off('SIGTERM', onSig);
    if (result.status === 'IMPORTED' || result.status === 'RESUMED' || result.status === 'DONE' || result.status === 'ALREADY_CONFIGURED') {
      console.log(`结果：${result.status}${result.owner ? `（${result.owner}）` : ''}`);
      if (result.status !== 'ALREADY_CONFIGURED' && result.status !== 'CLOSED' && result.status !== 'CANCELLED') {
        console.log(nextStepLines().join('\n'));
      }
    } else {
      console.log(`设置结束：${result.status}`);
      process.exitCode = result.status === 'CANCELLED' || result.status === 'CLOSED' ? 0 : 1;
    }
  } else if (cmd === 'setup-vault') {
    const publicOrigin = options['public-origin'] ?? null;
    if (publicOrigin && !paths.instance) throw new LocalWalletSetupError('USAGE', '--public-origin 只用于独立实例（同时指定 --instance <名称>）');
    if (publicOrigin && !/^[1-9][0-9]{0,4}$/.test(options.port ?? '')) throw new LocalWalletSetupError('USAGE', '--public-origin 需要同时指定本机监听端口 --port <端口>');
    if (!publicOrigin && options.port) throw new LocalWalletSetupError('USAGE', '--port 只与 --public-origin 一起使用');
    let rpId;
    try { rpId = publicOrigin ? new URL(publicOrigin).hostname : undefined; } catch { throw new LocalWalletSetupError('PUBLIC_ORIGIN', '公开地址不是有效的 URL'); }
    console.log(instanceLines().join('\n'));
    console.log(publicOrigin
      ? `网页设置：创建加密金库。本机只监听 127.0.0.1:${options.port}，由本机 TLS 代理以 ${publicOrigin} 提供；通行密钥 rpId 为 ${rpId}，以后不能更换。私钥只在浏览器内加密，设置服务只接收密文与公开信息。`
      : '本机网页设置：创建加密金库（地址为 http://localhost:<端口>，只监听本机回环）。私钥只在浏览器内加密，设置服务只接收密文与公开信息。');
    console.log('需要支持 PRF 的通行密钥。不会激活账户、转入资产、委托资源或广播；完成后服务保持锁定。');
    const noBrowser = flags.has('--no-browser') || !!publicOrigin;
    const session = await startSetupVaultWeb({
      envFile: ENV_FILE, repoRoot: REPO_ROOT, dbFile: DB_FILE, progressFile: PROGRESS_FILE, keyDir: KEY_DIR,
      chain: chainFor(), expectedChainId: NILE.chainId, acl: defaultAcl(), openStores,
      openBrowser: noBrowser ? null : openSystemBrowser,
      ...(publicOrigin ? { publicOrigin, rpId, port: Number(options.port) } : {}),
    });
    if (session.mode === 'RESUME') console.log('发现已通过验证但未保存完成的金库设置；打开页面后可继续保存（不需要再次输入私钥）。');
    console.log(publicOrigin
      ? '请在要注册通行密钥的设备浏览器中打开下面这条完整链接（必须包含 #token=…）：'
      : '请在本机浏览器打开下面这条完整链接（必须包含 #token=…，且主机名必须是 localhost）：');
    console.log(session.url);
    console.log('不要把这条链接发给任何人。完成后本进程会自行退出并释放身份租约。按 Ctrl+C 可取消。');
    const onSig = () => { session.close().catch(() => {}); };
    process.once('SIGINT', onSig);
    process.once('SIGTERM', onSig);
    const result = await session.done;
    process.off('SIGINT', onSig);
    process.off('SIGTERM', onSig);
    console.log(`设置结束：${result.status}${result.owner ? `（${result.owner}）` : ''}`);
    if (result.status === 'CREATED' || result.status === 'RESUMED') {
      console.log('金库已保存。重新启动服务后本地钱包保持锁定（登录解锁入口尚未接入）。可运行 check 查看状态。');
    } else {
      process.exitCode = result.status === 'CANCELLED' || result.status === 'CLOSED' ? 0 : 1;
    }
  } else if (cmd === 'setup') {
    if (!process.stdin.isTTY) throw new LocalWalletSetupError('NOT_INTERACTIVE', 'setup 必须在交互式终端中运行（私钥不接受管道、文件或命令行参数）');
    console.log(instanceLines().join('\n'));
    console.log(`终端 setup（备用）。首选：node scripts/local-wallet-admin.mjs setup-web${instanceArg}`);
    console.log('本机初始化：导入现有钱包 A（Nile）。不会激活账户、转入资产、委托资源或广播交易。');
    if (process.env.TERM_PROGRAM === 'vscode') {
      console.log('提示：当前是编辑器内置终端。私钥输入不回显，但建议改用系统 PowerShell 窗口，或改用 setup-web。');
    }
    console.log('步骤：输入 A 的私钥两次（不显示）→ 工具显示该私钥对应的完整地址 → 核对无误后输入 yes。');
    const result = await runSetup({
      envFile: ENV_FILE, repoRoot: REPO_ROOT, dbFile: DB_FILE, progressFile: PROGRESS_FILE, keyDir: KEY_DIR,
      chain: chainFor(), expectedChainId: NILE.chainId, acl: defaultAcl(), openStores, probeService,
      prompt: { text: visibleLine, secret: hiddenLine },
      out: (text) => console.log(text),
    });
    if (result.status !== 'ALREADY_CONFIGURED') {
      console.log(nextStepLines().join('\n'));
    }
  } else if (cmd === 'check') {
    const report = await check();
    console.log([...instanceLines(), ...(report.keyFile ? [`配置的密钥文件：${report.keyFile}`] : []), ''].join('\n'));
    console.log(formatCheckLines(report).join('\n'));
    const fails = !report.ok || (flags.has('--require-ready') && !report.ready);
    process.exitCode = fails ? 1 : 0;
  } else if (cmd === 'status') {
    const snap = readDbSnapshot(DB_FILE);
    console.log(JSON.stringify({
      instance: paths.instance ?? 'default',
      databaseFile: DB_FILE,
      databaseFound: snap.exists,
      users: snap.users.map((u) => ({ userId: u.userId, username: u.username, owner: u.ownerHex41, disabled: u.disabled })),
      initClosed: snap.flags.INIT_CLOSED === '1',
      initTokenPending: !!(snap.initSecret && !snap.initSecret.consumedAt),
      initTokenFilePresent: fs.existsSync(INIT_FILE),
      signingPaused: snap.flags.SIGNING_PAUSED === '1',
      configVersion: Number(snap.flags.OWNER_CONFIG_VERSION ?? 1),
      pendingTransfers: snap.pending.count,
      lease: snap.lease,
      error: snap.error,
    }, null, 2));
  } else if (cmd === 'provenance') {
    if (!options.txid) throw new LocalWalletSetupError('USAGE', `用法：provenance --txid <64 位十六进制 txID> [--instance <名称>]`);
    console.log(`实例：${paths.instance ?? 'default'}（只读，不修改数据库）`);
    if (!fs.existsSync(DB_FILE)) {
      console.log(`txID：${options.txid}\n结论：来源记录不完整（本实例还没有数据库）`);
      process.exitCode = 1;
    } else {
      const db = new DatabaseSync(DB_FILE, { readOnly: true });
      try {
        const report = buildTxProvenanceReport(db, options.txid, { instanceId: paths.instance ?? 'default' });
        console.log(formatTxProvenanceLines(report, { ownerText: (hex41) => (hex41 ? base58FromHex41(hex41) : '—') }).join('\n'));
        console.log('说明：以上为本机审计记录，不是链上提供的密钥来源证明；早于本记录功能的交易不按当前配置倒推来源。');
        process.exitCode = report.verdict === 'COMPLETE' ? 0 : 1;
      } finally {
        db.close();
      }
    }
  } else if (cmd === 'migrate') {
    if (paths.instance) console.log(instanceLines().join('\n'));
    const { before, after, changed } = migrateInstanceProvenanceSchema(paths);
    if (!changed) {
      console.log('密钥来源审计表：已齐全，未改动数据库');
    } else {
      console.log(`密钥来源审计表：缺少 ${before.join('、')}`);
      console.log(after.length ? `迁移后仍缺少：${after.join('、')}` : '迁移完成：审计表与列已齐全（未写入任何运行、解锁或签名记录）');
      if (after.length) process.exitCode = 1;
    }
  } else if (cmd === 'session-status' || cmd === 'control-status' || cmd === 'lock' || cmd === 'revoke-sessions') {
    if (!paths.instance) throw new LocalWalletSetupError('INSTANCE_REQUIRED', '本机管理必须明确指定 --instance');
    if (!fs.existsSync(DB_FILE)) throw new LocalWalletSetupError('NO_DATABASE', '实例数据库不存在');
    const db = new DatabaseSync(DB_FILE, { readOnly: cmd === 'session-status' || cmd === 'control-status' });
    try {
      if (cmd === 'session-status' || cmd === 'control-status') {
        console.log(JSON.stringify({ instance: paths.instance, ...controlStatus(db) }, null, 2));
      } else {
        const request = requestControlLock(db);
        const deadline = Date.now() + 10000;
        while (!lockAcknowledged(db, request)) {
          if (Date.now() >= deadline) throw new LocalWalletSetupError('LOCK_UNCONFIRMED', '锁定请求已提交但未确认；请检查服务状态，不应视为锁定成功');
          await new Promise(resolve => setTimeout(resolve, 200));
        }
        console.log('LOCKED：服务已确认锁定；本实例登录会话已撤销；没有取得浏览器会话、不签名、不广播。');
      }
    } finally { db.close(); }
  } else if (cmd === 'pause-signing' || cmd === 'resume-signing') {
    if (!fs.existsSync(DB_FILE)) throw new LocalWalletSetupError('NO_DATABASE', '还没有数据库；先启动一次服务');
    if (cmd === 'resume-signing') {
      const report = await check();
      if (!report.ok || !report.users.initialized) {
        console.log(formatCheckLines(report).join('\n'));
        throw new LocalWalletSetupError('CHECK_FAILED', 'check 未通过或管理用户未初始化；不恢复签名');
      }
    }
    const { lw, close } = openStores(DB_FILE);
    try {
      lw.setFlag('SIGNING_PAUSED', cmd === 'pause-signing' ? '1' : '0');
    } finally {
      close();
    }
    console.log(cmd === 'pause-signing' ? 'SIGNING_PAUSED=1' : 'SIGNING_PAUSED=0');
  } else if (cmd === 'tronlink-verify' || cmd === 'tronlink-import' || cmd === 'tronlink-reimport') {
    const doReplace = cmd === 'tronlink-reimport';
    const doImport = cmd === 'tronlink-import' || doReplace;
    if (!options.profile || !options.owner) {
      throw new LocalWalletSetupError(
        'USAGE',
        `用法：${cmd} --profile "Profile <数字>" --owner <A 的 T 开头地址> [--instance <名称>] [--no-browser]`,
      );
    }
    if (doImport && !paths.instance) {
      throw new LocalWalletSetupError(
        'USAGE',
        `${cmd} 必须使用 --instance <测试实例名>，避免写入正式环境的 A 配置或密钥目录`,
      );
    }
    const ownerHex41 = addressBytes(options.owner).toString('hex');
    const configuredOwner = readEnvText(readOwnerEnv(), ENV_OWNER);
    if (configuredOwner && addressBytes(configuredOwner).toString('hex') !== ownerHex41) {
      throw new LocalWalletSetupError('OWNER_CONFIG_MISMATCH', `--owner 与当前实例配置的 A（${maskAddress(base58FromHex41(addressBytes(configuredOwner).toString('hex')))}）不一致；可改用 --instance 指定测试实例`);
    }
    const acl = defaultAcl();
    if (doImport) {
      const assess = doReplace ? assessTronlinkReplaceGate : assessTronlinkImportGate;
      const gate = assess({ envText: readOwnerEnv(), keyDir: KEY_DIR, ownerHex41 });
      if (!gate.ok) throw new LocalWalletSetupError(gate.code, gate.message);
    }
    console.log(instanceLines().join('\n'));
    if (doReplace) {
      console.log(`重新导入：读取 Chrome ${options.profile} 中 TronLink 的当前 keyring，密码验证并核对 A（${maskAddress(base58FromHex41(ownerHex41))}）后，由你确认替换本实例现有的密文快照。`);
      console.log('只替换同一 A 的密文快照；不保存密码；不签名、不广播。正在运行的服务会检测到变化并锁定，需重启后再解锁。需要先关闭全部 Chrome 窗口（包括后台运行）。');
    } else if (doImport) {
      console.log(`导入：读取 Chrome ${options.profile} 中 TronLink 的当前 keyring，密码验证并核对 A（${maskAddress(base58FromHex41(ownerHex41))}）后，由你确认写入密文快照。`);
      console.log('只保存密文与可信 A；不保存密码；导入后保持锁定；不签名、不广播。需要先关闭全部 Chrome 窗口（包括后台运行）。');
    } else {
      console.log(`只读验证：读取 Chrome ${options.profile} 中 TronLink 的当前 keyring，用你在本机页面输入的密码解密并核对 A（${maskAddress(base58FromHex41(ownerHex41))}）。`);
      console.log('不保存密文或密码、不签名、不广播；不读取 .env 中的任何密码。需要先关闭全部 Chrome 窗口（包括后台运行）。');
    }
    await prepareChromeForImport();
    const snapshot = await loadTronlinkKeyringSnapshot({
      userDataDir: defaultChromeUserDataDir(), profile: options.profile, acl, countChrome: () => countChromeProcesses(),
    });
    console.log(`已读取当前 keyring：格式 ${snapshot.format}（存储编码 ${snapshot.encoding}），密文 ${snapshot.data.length} 字节，复制 ${snapshot.source.filesCopied} 个数据库文件；临时副本已删除。`);
    const noBrowser = flags.has('--no-browser');
    const session = await startTronlinkVerifyWeb({
      snapshot, ownerHex41, profile: options.profile,
      openBrowser: noBrowser ? null : openSystemBrowser,
      log: (line) => console.log(line),
      importMode: doReplace ? 'replace' : 'import',
      importCommit: doImport
        ? () => (doReplace ? commitTronlinkReplace : commitTronlinkImport)({
          blob: snapshot, ownerHex41, profile: options.profile, envFile: ENV_FILE, keyDir: KEY_DIR, acl, repoRoot: REPO_ROOT,
        })
        : null,
    });
    console.log('请在本机浏览器打开下面这条完整链接（必须包含 #token=…；刷新页面会丢失凭证）：');
    console.log(session.url);
    console.log('不要把这条链接或密码发给任何人。完成或取消后本进程自行退出。按 Ctrl+C 可取消。');
    const onSig = () => { session.close().catch(() => {}); };
    process.once('SIGINT', onSig);
    process.once('SIGTERM', onSig);
    const result = await session.done;
    process.off('SIGINT', onSig);
    process.off('SIGTERM', onSig);
    if (result.status === 'IMPORTED' && doReplace) {
      console.log(result.unchanged
        ? `重新导入结束：UNCHANGED（${result.owner}）；新读取的密文与现有快照相同，未改动`
        : `重新导入结束：REPLACED（${result.owner}）；已替换密文快照；运行中的服务会锁定，请重启后用该密码解锁`);
      process.exitCode = 0;
    } else if (result.status === 'IMPORTED') {
      console.log(`导入结束：IMPORTED（${result.owner}）；已写入密文快照；服务保持锁定`);
      process.exitCode = 0;
    } else {
      console.log(`${doImport ? '导入' : '验证'}结束：${result.status}${result.owner ? `（${result.owner}）` : ''}`);
      process.exitCode = (!doImport && result.status === 'VERIFIED') ? 0 : 1;
    }
  } else {
    console.error('Unknown command. Use: session-status | lock | setup-web | setup-vault | setup | tronlink-verify | tronlink-import | tronlink-reimport | check | status | provenance | migrate | pause-signing | resume-signing  [--instance <name>]');
    process.exitCode = 2;
  }
} catch (e) {
  if (e instanceof LocalWalletSetupError || e instanceof LocalWalletConfigError) {
    console.error(`失败［${e.code}］：${e.message}`);
  } else {
    console.error(`失败：${e?.message ?? String(e)}`);
  }
  process.exitCode = 1;
}
