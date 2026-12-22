import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {pairingQrText} from './pairing-qr.mjs';
import {writePrivateFileExclusive} from '../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';

const require = createRequire(import.meta.url);
const QRCode = require('qrcode');
const scriptPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'show-pairing-qr.ps1');

export async function pairingQrPng(text) {
  return QRCode.toBuffer(text, {errorCorrectionLevel: 'H', margin: 4, width: 640, color: {dark: '#000000', light: '#ffffff'}});
}

export async function writePairingQrImage({dir, fileName, text, acl}) {
  const png = await pairingQrPng(text);
  const finalPath = path.join(dir, fileName);
  // Reusable unused pairings re-encode workflowOrigin onto the same PNG path.
  if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
  const fd = fs.openSync(finalPath, 'wx', 0o600);
  try { fs.writeSync(fd, png); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
  acl.restrict(finalPath);
  return finalPath;
}

function powershellLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

export function showPairingQr(pngPath, statusPath) {
  if (process.platform !== 'win32') return false;
  const command = `Start-Process -FilePath powershell.exe -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',${powershellLiteral(scriptPath)},'-PngPath',${powershellLiteral(pngPath)},'-StatusPath',${powershellLiteral(statusPath)}`;
  const child = spawn('powershell.exe', ['-NoProfile', '-Command', command], {stdio: 'ignore', windowsHide: true});
  child.unref();
  return true;
}

export async function presentIssuedPairing({code, origin, workflowOrigin, secretsDir, statePath, acl, repoRoot}) {
  const payload = pairingQrText(origin, code, workflowOrigin || origin);
  const fileName = `pairing-qr-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const jsonPath = writePrivateFileExclusive({dir: secretsDir, fileName, text: payload + '\n', acl, repoRoot}).file;
  const image = await writePairingQrImage({dir: secretsDir, fileName: fileName.replace(/\.json$/, '.png'), text: payload, acl});
  const statusPath = jsonPath.replace(/\.json$/, '.status.json');
  fs.writeFileSync(statusPath, `${JSON.stringify({valid: true})}\n`);
  showPairingQr(image, statusPath);
  watchPairingQr({jsonPath, statusPath, statePath});
}

export function watchPairingQr({jsonPath, statusPath, statePath}) {
  const watcher = path.join(path.dirname(fileURLToPath(import.meta.url)), 'pairing-qr-watch.mjs');
  const child = spawn(process.execPath, [watcher, jsonPath, statusPath, statePath], {detached: true, stdio: 'ignore', windowsHide: true});
  child.unref();
}
