/**
 * Patches @graphprotocol/graph-cli deploy.js to avoid "Cannot read properties of undefined (reading 'playground')"
 * when Graph Node does not return playground/queries in subgraph_deploy response (e.g. local graph-node).
 * Run after yarn install so the fix persists. Safe to run multiple times.
 */
const fs = require('fs');
const path = require('path');

const UNSAFE_BLOCK_1 =
  '                else {\n' +
  '                    spinner.stop();\n' +
  '                    const base = requestUrl.protocol + \'//\' + requestUrl.hostname;\n' +
  '                    let playground = res.playground;\n' +
  '                    let queries = res.queries;\n' +
  '                    // Add a base URL if graph-node did not return the full URL\n' +
  '                    if (playground.charAt(0) === \':\') {\n' +
  '                        playground = base + playground;\n' +
  '                    }\n' +
  '                    if (queries.charAt(0) === \':\') {\n' +
  '                        queries = base + queries;\n' +
  '                    }\n' +
  '                    gluegun_1.print.success(`Deployed to ${playground}`);';

const SAFE_BLOCK_1 =
  '                else {\n' +
  '                    spinner.stop();\n' +
  '                    const base = requestUrl.protocol + \'//\' + requestUrl.hostname;\n' +
  '                    const fallbackUrl = base + \'/subgraphs/name/\' + subgraphName;\n' +
  '                    let playground = (res && res.playground) != null ? res.playground : fallbackUrl;\n' +
  '                    let queries = (res && res.queries) != null ? res.queries : fallbackUrl;\n' +
  '                    // Add a base URL if graph-node did not return the full URL\n' +
  '                    if (typeof playground === \'string\' && playground.charAt(0) === \':\') {\n' +
  '                        playground = base + playground;\n' +
  '                    }\n' +
  '                    if (typeof queries === \'string\' && queries.charAt(0) === \':\') {\n' +
  '                        queries = base + queries;\n' +
  '                    }\n' +
  '                    gluegun_1.print.success(`Deployed to ${playground}`);';

const UNSAFE_BLOCK_2 =
  '                else {\n' +
  '                    spinner.stop();\n' +
  '                    const base = requestUrl.protocol + \'//\' + requestUrl.hostname;\n' +
  '                    let playground = res.playground;\n' +
  '                    let queries = res.queries;\n' +
  '                    // Add a base URL if graph-node did not return the full URL\n' +
  '                    if (playground.charAt(0) === \':\') {\n' +
  '                        playground = base + playground;\n' +
  '                    }\n' +
  '                    if (queries.charAt(0) === \':\') {\n' +
  '                        queries = base + queries;\n' +
  '                    }\n' +
  '                    if (isHostedService) {';

const SAFE_BLOCK_2 =
  '                else {\n' +
  '                    spinner.stop();\n' +
  '                    const base = requestUrl.protocol + \'//\' + requestUrl.hostname;\n' +
  '                    const fallbackUrl = base + \'/subgraphs/name/\' + subgraphName;\n' +
  '                    let playground = (res && res.playground) != null ? res.playground : fallbackUrl;\n' +
  '                    let queries = (res && res.queries) != null ? res.queries : fallbackUrl;\n' +
  '                    // Add a base URL if graph-node did not return the full URL\n' +
  '                    if (typeof playground === \'string\' && playground.charAt(0) === \':\') {\n' +
  '                        playground = base + playground;\n' +
  '                    }\n' +
  '                    if (typeof queries === \'string\' && queries.charAt(0) === \':\') {\n' +
  '                        queries = base + queries;\n' +
  '                    }\n' +
  '                    if (isHostedService) {';

function findDeployJs(dir, collected = []) {
  if (!fs.existsSync(dir)) return collected;
  const deployPath = path.join(dir, 'dist', 'commands', 'deploy.js');
  if (fs.existsSync(deployPath)) collected.push(deployPath);
  const sub = path.join(dir, 'node_modules', '@graphprotocol', 'graph-cli');
  if (fs.existsSync(sub)) findDeployJs(sub, collected);
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) {
      if (e.isDirectory() && e.name === 'node_modules') {
        const gc = path.join(dir, e.name, '@graphprotocol', 'graph-cli');
        if (fs.existsSync(gc)) findDeployJs(gc, collected);
      }
    }
  } catch (_) {}
  return collected;
}

const root = path.resolve(__dirname, '..');
const deployFiles = findDeployJs(root);
// Also scan packages/*/node_modules for graph-cli (e.g. uniswap-v3-subgraph)
const packagesDir = path.join(root, 'packages');
if (fs.existsSync(packagesDir)) {
  for (const name of fs.readdirSync(packagesDir)) {
    const gc = path.join(packagesDir, name, 'node_modules', '@graphprotocol', 'graph-cli');
    if (fs.existsSync(gc)) deployFiles.push(...findDeployJs(gc));
  }
}
const unique = [...new Set(deployFiles)];
let patched = 0;
for (const file of unique) {
  let content = fs.readFileSync(file, 'utf8');
  if (content.includes('res.playground') && !content.includes('res && res.playground')) {
    content = content.replace(UNSAFE_BLOCK_1, SAFE_BLOCK_1).replace(UNSAFE_BLOCK_2, SAFE_BLOCK_2);
    if (content.includes('res && res.playground')) {
      fs.writeFileSync(file, content);
      patched++;
    }
  }
}
if (patched > 0) {
  console.log(`[patch-graph-cli-playground] Patched ${patched} graph-cli deploy.js (playground fix).`);
}
