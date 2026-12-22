/**
 * Write AT01—AT16 defensive regression evidence. Does not promote formal gates.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runAt01At16DefenseRegression} from '../src/at/at01-at16-defense-regression.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'evidence', 'at-defense');
fs.mkdirSync(outDir, {recursive: true});

const report = await runAt01At16DefenseRegression();
const outPath = path.join(outDir, 'AT01-AT16-CHECK.json');
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));

if (report.AT_FAILED > 0) process.exitCode = 1;
