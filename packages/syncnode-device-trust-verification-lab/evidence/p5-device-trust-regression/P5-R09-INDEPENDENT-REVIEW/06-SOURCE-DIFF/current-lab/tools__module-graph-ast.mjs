/**
 * P5 AR04 — AST-based extraction of module specifiers (evaluation helper, lab only).
 * Reports resolvable relative specifiers AND the cases a regex scan silently misses
 * (computed dynamic imports, `new URL('./x', import.meta.url)` assets).
 */
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const acorn = require('acorn');

function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const key of Object.keys(node)) {
    const value = node[key];
    if (Array.isArray(value)) for (const child of value) walk(child, visit);
    else if (value && typeof value === 'object' && typeof value.type === 'string') walk(value, visit);
  }
}

const isRelative = (spec) => typeof spec === 'string' && /^\.{1,2}\//.test(spec);

/** @returns {{relative: string[], bare: string[], unresolved: string[], assets: string[]}} */
export function extractSpecifiersAst(source, {sourceType = 'module'} = {}) {
  const ast = acorn.parse(source, {ecmaVersion: 'latest', sourceType, allowHashBang: true});
  const out = {relative: new Set(), bare: new Set(), unresolved: [], assets: new Set()};
  const add = (spec) => { if (isRelative(spec)) out.relative.add(spec); else if (typeof spec === 'string') out.bare.add(spec); };
  walk(ast, (node) => {
    if ((node.type === 'ImportDeclaration' || node.type === 'ExportAllDeclaration' || node.type === 'ExportNamedDeclaration') && node.source) {
      add(node.source.value);
    } else if (node.type === 'ImportExpression') {
      if (node.source.type === 'Literal') add(node.source.value);
      else if (node.source.type === 'TemplateLiteral' && node.source.expressions.length === 0) add(node.source.quasis[0].value.cooked);
      else out.unresolved.push(source.slice(node.start, node.end));
    } else if (node.type === 'NewExpression' && node.callee.name === 'URL' && node.arguments.length === 2
      && node.arguments[0].type === 'Literal' && node.arguments[1].type === 'MemberExpression'
      && node.arguments[1].object.type === 'MetaProperty' && isRelative(node.arguments[0].value)) {
      out.assets.add(node.arguments[0].value);
    }
  });
  return {relative: [...out.relative], bare: [...out.bare], unresolved: out.unresolved, assets: [...out.assets]};
}

/** The regex strategy currently used by `workflow-static-module-graph.test.mjs` (kept for comparison). */
export function extractSpecifiersRegex(source) {
  const found = new Set();
  const staticImport = /(?:^|[\s;}])(?:import|export)\s+(?:[^'"()]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/g;
  const dynamicImport = /import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;
  for (const re of [staticImport, dynamicImport]) for (const m of source.matchAll(re)) found.add(m[1]);
  return [...found];
}
