import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { firstPairDiagnostics } from '../automation/r538/first-pair-diagnostics.mjs';
const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const python = path.join(pkg, 'tools', '.venv-wireless', 'Scripts', 'python.exe');
const command = process.argv[2] || 'doctor';
if (!['doctor', 'experiment'].includes(command)) throw Error('Use doctor or experiment');
function run(bin, args, timeout = 15000) {
  return spawnSync(bin, args, { encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 2 * 1024 * 1024 });
}
const help = run(python, ['-m', 'pymobiledevice3', 'remote', 'pair-host', '--help']);
const ver = run(python, ['-c', 'from importlib.metadata import version; print(version("pymobiledevice3"))']);
const tail = run('tailscale', ['status', '--json']);
let overlay = {};
try { overlay = JSON.parse(tail.stdout); } catch { /* unavailable is a blocker */ }
let records = 0;
try { records = fs.readdirSync(path.join(os.homedir(), '.pymobiledevice3')).filter(n => /^remote_.*\.plist$/.test(n)).length; } catch { /* no records */ }
const report = firstPairDiagnostics({ tool: { version: ver.status === 0 ? ver.stdout.trim() : null,
  pairHostSupported: help.status === 0 && /pair-host|pairable/i.test(help.stdout) }, overlay, records });
if (command === 'experiment') {
  // Deliberately bounded and local-terminal-only: transient pairing PINs are not written to evidence.
  if (!report.tool.pairHostSupported) throw Error('PAIR_HOST_TOOL_UNAVAILABLE');
  const result = spawnSync(python, ['-m', 'pymobiledevice3', 'remote', 'pair-host', '--name', 'SyncNode-FirstPair-Research', '--timeout', '20'],
    { stdio: 'inherit', timeout: 30000, windowsHide: true });
  process.stdout.write('\nListener exit is not evidence of first cross-network pairing. Validate the new device record and handshake separately.\n');
  process.exitCode = result.status === 0 ? 0 : 2;
} else {
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.hostPrerequisitesReady ? 0 : 2;
}
