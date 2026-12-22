#!/usr/bin/env node
/**
 * F01/F02: pin upstream commits and fetch LICENSE files (no production secrets).
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const upstreamDir = join(root, 'upstream');
mkdirSync(upstreamDir, { recursive: true });

const repos = [
  { id: 'SimpleWebAuthn', url: 'https://github.com/MasterKale/SimpleWebAuthn.git', npm: '@simplewebauthn/server' },
  { id: 'jose', url: 'https://github.com/panva/jose.git', npm: 'jose' },
  { id: 'opa', url: 'https://github.com/open-policy-agent/opa.git' },
  { id: 'playwright', url: 'https://github.com/microsoft/playwright.git', npm: 'playwright' },
  { id: 'sqlite', url: 'https://github.com/sqlite/sqlite.git' },
  { id: 'OWASP-ASVS', url: 'https://github.com/OWASP/ASVS.git' },
  { id: 'OpenSSF-Scorecard', url: 'https://github.com/ossf/scorecard.git' },
];

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function head(url) {
  const out = execFileSync('git', ['ls-remote', url, 'HEAD'], { encoding: 'utf8' });
  return out.trim().split(/\s+/)[0];
}

async function fetchLicense(url, commit, dest) {
  const name = url.replace('https://github.com/', '').replace(/\.git$/, '');
  const candidates = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING'];
  for (const file of candidates) {
    const raw = `https://raw.githubusercontent.com/${name}/${commit}/${file}`;
    try {
      const res = await fetch(raw);
      if (!res.ok) continue;
      const body = Buffer.from(await res.arrayBuffer());
      writeFileSync(dest, body);
      return { file, sha256: sha256(body) };
    } catch {
      /* try next */
    }
  }
  return null;
}

const obtainedAt = new Date().toISOString();
const components = [];

for (const repo of repos) {
  const commit = head(repo.url);
  const licensePath = join(upstreamDir, `${repo.id}.LICENSE`);
  const license = await fetchLicense(repo.url, commit, licensePath);
  let npmVersion = null;
  if (repo.npm) {
    try {
      npmVersion = execFileSync('npm', ['view', repo.npm, 'version'], { encoding: 'utf8' }).trim();
    } catch {
      npmVersion = null;
    }
  }
  components.push({
    id: repo.id,
    repository: repo.url,
    commit,
    npm: repo.npm || null,
    npmVersion,
    license,
    obtainedAt,
  });
  console.log(`${repo.id} ${commit}`);
}

const manifest = {
  project: 'SyncNode Bypass Security Lab',
  version: '1.0',
  baseline: 'BYPASS-V1',
  obtainedAt,
  note: 'Commits pinned via git ls-remote HEAD; LICENSE files fetched when publicly available. Full source trees are not vendored into the lab ZIP; F01 records pins and obtainment evidence here.',
  components,
};

writeFileSync(join(root, 'UPSTREAM-MANIFEST.json'), JSON.stringify(manifest, null, 2));
console.log('wrote UPSTREAM-MANIFEST.json');
