/**
 * Post-process typechain-generated files to add .js extensions to relative
 * import/export paths for Node16/NodeNext moduleResolution (e.g. backend build).
 * Run after: npm run typechain
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONTRACTS_DIR = path.join(__dirname, 'src/contracts');

function addJsExtensionToRelativePaths(content) {
  return content
    // from "./factories" -> "./factories/index.js"
    .replace(
      /(from\s+['"])(\.\/)(factories)(['"])/g,
      '$1$2$3/index.js$4'
    )
    // from "./Foo" or } from "./common" etc. -> "./Foo.js" (skip if already .js)
    .replace(
      /(from\s+['"])(\.\/[^'"]+?)(['"])/g,
      (_, prefix, p, suffix) =>
        p.endsWith('.js') ? prefix + p + suffix : prefix + p + '.js' + suffix
    )
    // from "../Foo" or } from "../common" -> "../Foo.js"
    .replace(
      /(from\s+['"])(\.\.\/[^'"]+?)(['"])/g,
      (_, prefix, p, suffix) =>
        p.endsWith('.js') ? prefix + p + suffix : prefix + p + '.js' + suffix
    );
}

function walkDir(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      walkDir(full);
    } else if (e.isFile() && e.name.endsWith('.ts') && !e.name.endsWith('.d.ts')) {
      let content = fs.readFileSync(full, 'utf8');
      const updated = addJsExtensionToRelativePaths(content);
      if (updated !== content) {
        fs.writeFileSync(full, updated, 'utf8');
        console.log('Patched:', path.relative(CONTRACTS_DIR, full));
      }
    }
  }
}

if (!fs.existsSync(CONTRACTS_DIR)) {
  console.warn('patch-contracts-js-extensions: src/contracts not found, run typechain first');
  process.exit(0);
}

walkDir(CONTRACTS_DIR);
console.log('patch-contracts-js-extensions: done');
