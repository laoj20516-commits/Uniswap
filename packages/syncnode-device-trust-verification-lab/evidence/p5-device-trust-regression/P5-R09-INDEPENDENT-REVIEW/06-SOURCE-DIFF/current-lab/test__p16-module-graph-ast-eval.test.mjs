import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {extractSpecifiersAst, extractSpecifiersRegex} from '../tools/module-graph-ast.mjs';

// P5 AR04 — evaluate AST (acorn) vs the regex scan used by workflow-static-module-graph.test.mjs.
const here = path.dirname(fileURLToPath(import.meta.url));
const V2_ROOT = path.join(here, '../../syncnode-v2.4');

const CASES = [
  {name: 'plain static import', src: "import a from './a.js';", regex: ['./a.js'], ast: ['./a.js']},
  {name: 'multi-line import with comment', src: "import {\n  a, // keep\n  b,\n} from './m.js';", regex: ['./m.js'], ast: ['./m.js']},
  {name: 'export * from', src: "export * from './all.js';", regex: ['./all.js'], ast: ['./all.js']},
  {name: 'export {x} from', src: "export {x} from './named.js';", regex: ['./named.js'], ast: ['./named.js']},
  {name: 'side-effect import', src: "import './side.js';", regex: ['./side.js'], ast: ['./side.js']},
  {name: 'import with attributes', src: "import data from './d.json' with {type: 'json'};", regex: ['./d.json'], ast: ['./d.json']},
  {name: 'literal dynamic import', src: "await import('./lazy.js');", regex: ['./lazy.js'], ast: ['./lazy.js']},
  {name: 'no-substitution template dynamic import', src: 'await import(`./tpl.js`);', regex: [], ast: ['./tpl.js']},
  // false positives of the regex (text that merely LOOKS like an import)
  {name: 'import text inside a line comment', src: "// import x from './commented.js'\nexport const a = 1;", regex: ['./commented.js'], ast: []},
  {name: 'import text inside a block comment', src: "/* import y from './block.js' */ export const b = 1;", regex: ['./block.js'], ast: []},
  {name: 'import text inside a string', src: "export const s = \"import './in-string.js'\";", regex: [], ast: []},
];

test('AR04: should extract exactly the real specifiers on edge-case snippets (AST) and document regex divergences', () => {
  const regexWrong = [];
  for (const c of CASES) {
    assert.deepEqual(extractSpecifiersAst(c.src).relative.sort(), [...c.ast].sort(), `AST: ${c.name}`);
    const regex = extractSpecifiersRegex(c.src).sort();
    if (JSON.stringify(regex) !== JSON.stringify([...c.regex].sort())) assert.fail(`regex baseline for "${c.name}" changed: ${JSON.stringify(regex)}`);
    if (JSON.stringify(regex) !== JSON.stringify([...c.ast].sort())) regexWrong.push(c.name);
  }
  // regex diverges from the truth on: template-literal import (miss) and 2 comment look-alikes (the line-anchored regex happens not to match the string case) (false positives)
  assert.deepEqual(regexWrong.sort(), [
    'import text inside a block comment',
    'import text inside a line comment',
    'no-substitution template dynamic import',
  ]);
});

test('AR04: should flag specifiers a static crawl can never resolve instead of silently skipping them', () => {
  const dynamicVar = extractSpecifiersAst('const name = "x"; await import(name);');
  assert.equal(dynamicVar.unresolved.length, 1);
  assert.deepEqual(dynamicVar.relative, []);
  const computed = extractSpecifiersAst('await import(`./part-${n}.js`);');
  assert.equal(computed.unresolved.length, 1);
  assert.deepEqual(extractSpecifiersRegex('await import(`./part-${n}.js`);'), [], 'regex silently ignores it');
  const asset = extractSpecifiersAst("const w = new Worker(new URL('./worker.js', import.meta.url));");
  assert.deepEqual(asset.assets, ['./worker.js']);
  assert.deepEqual(extractSpecifiersRegex("const w = new Worker(new URL('./worker.js', import.meta.url));"), []);
  const bare = extractSpecifiersAst("import {z} from 'zod'; import './rel.js';");
  assert.deepEqual(bare.bare, ['zod']);
  assert.deepEqual(bare.relative, ['./rel.js']);
});

test('AR04: should reject unparsable source instead of returning a partial graph', () => {
  assert.throws(() => extractSpecifiersAst("import { from './broken.js'"), SyntaxError);
});

test('AR04: should agree with the regex on the real web/v25 and web/pwa modules (and report any difference)', () => {
  const dirs = [path.join(V2_ROOT, 'web/v25'), path.join(V2_ROOT, 'web/pwa')];
  const files = dirs.flatMap((dir) => fs.readdirSync(dir).filter((n) => /\.(m?js)$/.test(n) && !/\.test\./.test(n)).map((n) => path.join(dir, n)));
  assert.ok(files.length > 20, `expected many modules, got ${files.length}`);
  const differences = [];
  const unparsable = [];
  const unresolved = [];
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    let ast;
    try { ast = extractSpecifiersAst(source); } catch (error) { unparsable.push(`${path.basename(file)}: ${error.message}`); continue; }
    unresolved.push(...ast.unresolved.map((u) => `${path.basename(file)}: ${u.slice(0, 60)}`));
    const regex = extractSpecifiersRegex(source);
    const regexOnly = regex.filter((s) => !ast.relative.includes(s));
    const astOnly = ast.relative.filter((s) => !regex.includes(s));
    if (regexOnly.length || astOnly.length) differences.push({file: path.basename(file), regexOnly, astOnly});
  }
  console.log(`# AR04 real graph: ${files.length} files, differences=${JSON.stringify(differences)}, unresolved=${JSON.stringify(unresolved)}, unparsable=${JSON.stringify(unparsable)}`);
  assert.deepEqual(unparsable, [], 'every module must parse as ESM for AST scanning');
});
