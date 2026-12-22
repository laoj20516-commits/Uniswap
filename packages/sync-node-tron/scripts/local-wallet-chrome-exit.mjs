import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { countChromeProcesses } from './local-wallet-tronlink-source.mjs';
import { LocalWalletSetupError } from './local-wallet-keyfile.mjs';

function requestClose() {
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Get-Process -Name chrome -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { [void]$_.CloseMainWindow() }"], { windowsHide: true, timeout: 15000, stdio: 'ignore' });
  } catch {
    throw new LocalWalletSetupError('CHROME_CLOSE_FAILED', '无法请求 Chrome 正常退出；请手动退出 Chrome 后重试，未读取钱包');
  }
}

export async function prepareChromeForImport({
  count = () => countChromeProcesses(), close = requestClose,
  interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY),
  ask = null, log = console.log,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  timeoutMs = 120000, intervalMs = 1000,
} = {}) {
  const remaining = () => {
    const n = count();
    if (!Number.isInteger(n) || n < 0) throw new LocalWalletSetupError('PROCESS_CHECK_FAILED', '无法检查 Chrome 进程；未读取钱包');
    return n;
  };
  const n = remaining();
  if (!n) return;
  if (!interactive) throw new LocalWalletSetupError('CHROME_RUNNING', `Chrome 仍有 ${n} 个进程；请在交互终端运行以引导关闭，或退出 Chrome 后重试`);
  log(`检测到 ${n} 个 Chrome 进程。请先保存所有 Chrome 窗口的工作；确认后会请求正常关闭全部 Chrome 窗口，不强制结束进程。`);
  let answer;
  if (ask) answer = await ask();
  else {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try { answer = await rl.question('已保存工作，允许正常关闭 Chrome 并继续导入？输入 y 继续，其余取消：'); }
    finally { rl.close(); }
  }
  if (String(answer).trim().toLowerCase() !== 'y') throw new LocalWalletSetupError('CANCELLED', '已取消；未读取钱包');
  close();
  log('已请求正常退出；等待 Chrome 全部进程结束。若有保存提示请处理；若仍有后台进程，请从 Chrome 菜单退出。无需重新运行导入命令。');
  for (let elapsed = 0; ; elapsed += intervalMs) {
    if (!remaining()) { log('Chrome 已全部退出，继续读取一致副本。'); return; }
    if (elapsed >= timeoutMs) throw new LocalWalletSetupError('CHROME_RUNNING', '等待 Chrome 退出超时；未读取钱包。请退出后台 Chrome 后重试，不会强制结束进程');
    await sleep(intervalMs);
  }
}
