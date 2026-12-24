/**
 * Re-apply the lab adaptations on top of the byte-faithful tronlink.org index.html.
 * Run after scripts/sync-official-mirror.ps1 (it calls this). Idempotent.
 *
 * 1. Path-prefix safety: the lab is also served under https://…:8443/tronlab/, so root-absolute
 *    links (/dlDetails/, /) and "../home/" refs that climb above the mount are made relative.
 * 2. Header menus: "AI Support" / "Developer" become real <button>s beside (not around) their
 *    links; home.js hover on .developer is untouched; home/js/menu-trigger-a11y.js adds keyboard.
 * 3. Viewport: allow pinch-zoom (drop maximum-scale / user-scalable).
 *
 * Exits 1 when an expected upstream anchor is missing, so an upstream markup change is noticed
 * instead of silently shipping a half-patched page.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const lab = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(lab, 'index.html');
let html = fs.readFileSync(file, 'utf8');
const problems = [];

function patch(name, { done, apply }) {
  if (done(html)) return console.log(`= ${name}`);
  const next = apply(html);
  if (next === html || !done(next)) return problems.push(name);
  html = next;
  console.log(`+ ${name}`);
}

patch('relative /dlDetails/ links', {
  done: (h) => !/href="\/dlDetails\//.test(h) && /href="\.\/dlDetails\//.test(h),
  apply: (h) => h.replace(/href="\/dlDetails\//g, 'href="./dlDetails/'),
});

patch('relative home logo link', {
  done: (h) => h.includes('<a href="./" class="flex-center" aria-label="TronLink home">'),
  apply: (h) => h.replace('<a href="/" class="flex-center" aria-label="TronLink home">', '<a href="./" class="flex-center" aria-label="TronLink home">'),
});

patch('home/ refs stay under the mount', {
  done: (h) => !/"(?:\.\/)?(?:\.\.\/)+home\//.test(h),
  apply: (h) => h.replace(/"(?:\.\/)?(?:\.\.\/)+home\//g, '"./home/'),
});

patch('zoomable viewport', {
  done: (h) => h.includes('<meta name="viewport" content="width=device-width, initial-scale=1.0">'),
  apply: (h) => h.replace(
    /<meta name="viewport" content="width=device-width, initial-scale=1\.0, maximum-scale=1\.0, user-scalable=0">/,
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
  ),
});

for (const [label, wrapperClass, id] of [
  ['AI Support', 'margin-r developer ai-tools', 'menu-ai-support'],
  ['Developer', 'margin-r developer', 'menu-developer'],
]) {
  patch(`${label} menu button`, {
    done: (h) => h.includes(`aria-controls="${id}">${label}</button>`) && h.includes(`<section id="${id}" class="menu-dropdown-content"`),
    apply: (h) => h.replace(
      new RegExp(
        `<div target="_blank" rel="noopener noreferrer" class="${wrapperClass}" role="button" aria-expanded="false" aria-haspopup="true">(\\s*)${label}(\\s*)<section class="menu-dropdown-content"`,
      ),
      `<div class="${wrapperClass}">$1<button type="button" class="menu-trigger" aria-expanded="false" aria-haspopup="true" aria-controls="${id}">${label}</button>$2<section id="${id}" class="menu-dropdown-content"`,
    ),
  });
}

const STYLE = [
  '    <style>',
  '      /* Header menu triggers are real buttons; render them exactly like the former text label. */',
  '      .menu .developer > .menu-trigger { background: none; border: 0; margin: 0; padding: 0; font: inherit; line-height: inherit; letter-spacing: inherit; color: inherit; cursor: pointer; }',
  '    </style>',
].join('\n');
patch('menu button style', {
  done: (h) => h.includes('.menu .developer > .menu-trigger {'),
  apply: (h) => h.replace(/(<link href="home\/css\/home\.[0-9a-f]+\.css" rel="stylesheet" \/>\r?\n)/, `$1${STYLE}\n`),
});

patch('menu keyboard script', {
  done: (h) => h.includes('<script src="home/js/menu-trigger-a11y.js"></script>'),
  apply: (h) => h.replace(/(<script src="home\/js\/home\.[0-9a-f]+\.js"><\/script>\r?\n)/, '$1<script src="home/js/menu-trigger-a11y.js"></script>\n'),
});

if (problems.length) {
  console.error(`LAB_PATCH_FAILED: upstream anchor not found for: ${problems.join(', ')}`);
  process.exit(1);
}
fs.writeFileSync(file, html);
console.log('LAB_PATCHES_OK');
