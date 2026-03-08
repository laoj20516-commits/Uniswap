#!/usr/bin/env node
/**
 * Run nested builds for volume-subgraphs. Used by turbo.json; root stays packages/* only.
 * Order: prepare:mainnet (volume + const) -> codegen volume/crvusd -> graph build volume/crvusd.
 * (const/utils have build: "true"; skip "yarn run build" there to avoid Yarn workspace error.)
 */
import { execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function run(cmd, cwd = root) {
  execSync(cmd, { cwd, stdio: 'inherit', shell: true });
}

// 1) prepare:mainnet so subgraph.yaml + mapping + const index exist
run('npx mustache ../../config/mainnet.json subgraph.template.yaml > subgraph.yaml && npx mustache ../../config/mainnet.json src/mapping.template.ts > src/mapping.ts && npx mustache ../../config/mainnet.json src/services/rebase/rebase.template.ts > src/services/rebase/rebase.ts', path.join(root, 'subgraphs/volume'));
run('npx mustache ../../config/mainnet.json index.template.ts > index.ts && node ../../scripts/inject-rebasing.mjs ../../config/mainnet.json', path.join(root, 'packages/constants'));
// 2) codegen then build for subgraphs
run('npx graph codegen', path.join(root, 'subgraphs/volume'));
run('npx graph build', path.join(root, 'subgraphs/volume'));
run('npx graph codegen', path.join(root, 'subgraphs/crvusd'));
run('npx graph build', path.join(root, 'subgraphs/crvusd'));
