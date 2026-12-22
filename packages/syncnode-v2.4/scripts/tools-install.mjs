/**
 * Install tools/ with the same Node tip stack scripts prefer (upstream wallet-cli engines).
 * Falls back to PATH npm when no preferred Node is found.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveNodeDir} from '../tools/resolve.mjs';

const pkg=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const tools=path.join(pkg,'tools');
const nodeDir=resolveNodeDir({packageRoot:pkg});
const isWin=process.platform==='win32';
const npmCmd=nodeDir
 ?path.join(nodeDir,isWin?'npm.cmd':'npm')
 :(isWin?'npm.cmd':'npm');

if(nodeDir&&!fs.existsSync(npmCmd)){
 console.error(`Preferred Node dir has no npm: ${npmCmd}`);
 process.exit(1);
}

console.log(`tools:install using ${nodeDir||'PATH'} → ${npmCmd}`);
const r=spawnSync(npmCmd,['install','--prefix',tools],{
 stdio:'inherit',
 shell:isWin,
 env:process.env,
 cwd:pkg,
});
process.exit(r.status??1);
