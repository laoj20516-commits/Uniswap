/**
 * Re-exports legacy DutchOrderReactor typings kept in src/contracts but not generated
 * from abis (no DutchOrderReactor.json in ./abis). Typechain overwrites index files each build.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONTRACTS_DIR = path.join(__dirname, 'src/contracts');
const DUTCH_CONTRACT = path.join(CONTRACTS_DIR, 'DutchOrderReactor.ts');
const INDEX = path.join(CONTRACTS_DIR, 'index.ts');
const FACTORIES_INDEX = path.join(CONTRACTS_DIR, 'factories', 'index.ts');

const TYPE_EXPORT =
  'export type { DutchOrderReactor } from "./DutchOrderReactor.js";\n';
const FACTORY_EXPORT =
  'export { DutchOrderReactor__factory } from "./factories/DutchOrderReactor__factory.js";\n';
const FACTORIES_ONLY_EXPORT =
  'export { DutchOrderReactor__factory } from "./DutchOrderReactor__factory.js";\n';

function patchMainIndex(content) {
  if (content.includes('DutchOrderReactor } from "./DutchOrderReactor.js"')) {
    return content;
  }
  let out = content.replace(
    /(export type { DeploylessMulticall2 } from "\.\/DeploylessMulticall2\.js";\n)/,
    `$1${TYPE_EXPORT}`
  );
  out = out.replace(
    /(export { DeploylessMulticall2__factory } from "\.\/factories\/DeploylessMulticall2__factory\.js";\n)/,
    `$1${FACTORY_EXPORT}`
  );
  return out;
}

function patchFactoriesIndex(content) {
  if (content.includes('DutchOrderReactor__factory } from "./DutchOrderReactor__factory.js"')) {
    return content;
  }
  return content.replace(
    /(export { DeploylessMulticall2__factory } from "\.\/DeploylessMulticall2__factory\.js";\n)/,
    `$1${FACTORIES_ONLY_EXPORT}`
  );
}

if (!fs.existsSync(DUTCH_CONTRACT)) {
  console.log('patch-dutch-order-reactor-exports: DutchOrderReactor.ts missing, skip');
  process.exit(0);
}

for (const [file, fn] of [
  [INDEX, patchMainIndex],
  [FACTORIES_INDEX, patchFactoriesIndex],
]) {
  if (!fs.existsSync(file)) {
    console.warn('patch-dutch-order-reactor-exports: missing', file);
    continue;
  }
  const before = fs.readFileSync(file, 'utf8');
  const after = fn(before);
  if (after !== before) {
    fs.writeFileSync(file, after, 'utf8');
    console.log('patch-dutch-order-reactor-exports: updated', path.relative(__dirname, file));
  }
}
console.log('patch-dutch-order-reactor-exports: done');
