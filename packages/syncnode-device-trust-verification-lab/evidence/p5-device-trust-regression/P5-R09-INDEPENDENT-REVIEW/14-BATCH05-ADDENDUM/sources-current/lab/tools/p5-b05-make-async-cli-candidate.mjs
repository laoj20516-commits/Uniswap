/**
 * P5-REMEDIATION-BATCH05 — builds an EXPERIMENT-ONLY copy of the OpenBao non-dev lab in a temp dir where the two blocking
 * `spawnSync` bao CLI calls (operator init / operator unseal) become awaited async child processes with identical arguments, env,
 * exit-status handling and assertions. NOTHING in the repository is modified. The `taskkill` spawnSync in cleanup is kept as is.
 * Purpose: test whether removing the shared-event-loop freeze removes the AT09 ECONNRESET (mechanism check), not to ship a fix.
 * Usage: node tools/p5-b05-make-async-cli-candidate.mjs <outDir>   -> prints the candidate module path
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const labRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(process.argv[2]);
const src = path.join(labRoot, 'src', 'p09');
fs.mkdirSync(outDir, {recursive: true});
fs.copyFileSync(path.join(src, 'readiness-wait.mjs'), path.join(outDir, 'readiness-wait.mjs'));

let text = fs.readFileSync(path.join(src, 'openbao-nondev-lab.mjs'), 'utf8');
function replaceExactlyOnce(from, to) {
  const n = text.split(from).length - 1;
  if (n !== 1) throw new Error(`expected exactly one occurrence of: ${from} (found ${n})`);
  text = text.replace(from, () => to);
}

replaceExactlyOnce(
  "import {spawn, spawnSync} from 'node:child_process';",
  `import {spawn, spawnSync} from 'node:child_process';

// EXPERIMENT: non-blocking replacement for spawnSync (same result shape for what the lab reads: status, stdout, stderr).
function spawnAsyncCli(file, args, {env} = {}) {
  return new Promise((resolve) => {
    const c = spawn(file, args, {env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
    let stdout = '';
    let stderr = '';
    c.stdout.on('data', (d) => (stdout += d.toString('utf8')));
    c.stderr.on('data', (d) => (stderr += d.toString('utf8')));
    c.on('error', (error) => resolve({status: null, stdout, stderr, error}));
    c.on('close', (code) => resolve({status: code, stdout, stderr}));
  });
}`,
);
replaceExactlyOnce('const init = spawnSync(', 'const init = await spawnAsyncCli(');
replaceExactlyOnce('const unseal = spawnSync(exe, [\'operator\', \'unseal\', unsealKey], {', 'const unseal = await spawnAsyncCli(exe, [\'operator\', \'unseal\', unsealKey], {');
// The copy lives outside src/p09: keep `root` and the sibling import pointing at the real lab.
replaceExactlyOnce(
  "const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');",
  `const root = ${JSON.stringify(labRoot)};`,
);
replaceExactlyOnce("from './openbao-lab.mjs';", `from ${JSON.stringify(pathToFileURL(path.join(src, 'openbao-lab.mjs')).href)};`);
// `encoding: 'utf8'` options are ignored by the async helper (it always decodes utf8); drop nothing else.
const out = path.join(outDir, 'openbao-nondev-lab.async-cli.mjs');
fs.writeFileSync(out, text);
console.log(out);
