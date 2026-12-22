// Shared by verify-frozen-build.mjs and freeze-build.mjs: recompile a build directory from its own
// standard-input.json with the pinned compiler named in its compiler.json and compare every artifact.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const loadCompiler = require('./load-compiler.cjs');

export const NON_ARTIFACTS = new Set(['compiler.json', 'standard-input.json', 'SHA256SUMS.json', 'snapshot.json']);

/** [{ contractName, same }] for every artifact in `dir`; throws when the compiler is not pinned or compilation fails. */
export async function reproduceBuild(dir) {
  const label = path.basename(dir);
  const compilerInfo = JSON.parse(fs.readFileSync(path.join(dir, 'compiler.json'), 'utf8'));
  const kind = Object.entries(loadCompiler.pins).find(([, p]) => p.sha256 === compilerInfo.sha256)?.[0];
  if (!kind) throw Error(`${label}: compiler sha256 is not a pinned compiler`);
  const { compiler } = await loadCompiler(kind);
  if (compiler.version() !== compilerInfo.version) throw Error(`${label}: pinned compiler reports ${compiler.version()}`);
  const input = fs.readFileSync(path.join(dir, 'standard-input.json'), 'utf8');
  const output = JSON.parse(compiler.compile(input, { import: (p) => ({ error: 'Not in standard input: ' + p }) }));
  const errors = (output.errors ?? []).filter((e) => e.severity === 'error');
  if (errors.length) throw Error(`${label}: ${errors.map((e) => e.formattedMessage).join('\n')}`);
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !NON_ARTIFACTS.has(f)).sort().map((file) => {
    const a = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    const c = output.contracts?.[a.sourceName]?.[a.contractName];
    const same = !!c
      && c.evm.bytecode.object === a.evm.bytecode.object
      && c.evm.deployedBytecode.object === a.evm.deployedBytecode.object
      && JSON.stringify(c.abi) === JSON.stringify(a.abi);
    return { contractName: a.contractName, same };
  });
}
