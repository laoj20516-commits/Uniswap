#!/usr/bin/env node
/**
 * Replace __REPLACE_REBASING__ placeholder in packages/constants/index.ts
 * with rebasingPoolImplementations from the given config JSON.
 * Usage: from packages/constants, run: node ../../scripts/inject-rebasing.mjs ../../config/<network>.json
 */
import fs from 'fs';
import path from 'path';

const configPath = path.resolve(process.cwd(), process.argv[2] || '../../config/mainnet.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const indexPath = path.join(process.cwd(), 'index.ts');
let s = fs.readFileSync(indexPath, 'utf8');
const value = config.rebasingPoolImplementations ?? '[]';
s = s.replace(/= \[\]; \/\/ __REPLACE_REBASING__/, `= ${value};`);
fs.writeFileSync(indexPath, s);
