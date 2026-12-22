/**
 * R5.37 — write WINDOWS_PATH_REUSABLE audit to SyncNodeEvidence/R537 (outside repo).
 *   node scripts/r537-windows-path-reuse.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {evaluateWindowsPathReusable,R537_WINDOWS_MODULES_PRESENT} from '../automation/r535/src/windows-path-reuse.mjs';
import {defaultAcl,ensurePrivateDir,pathSafetyProblems} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {writePrivateFileExclusive} from '../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';

const pkg=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repoRoot=path.resolve(pkg,'../..');
const evidenceDir=path.resolve(process.env.R537_EVIDENCE||path.join(process.env.USERPROFILE,'SyncNodeEvidence','R537'));
if(pathSafetyProblems(evidenceDir,{repoRoot}).length)throw Error('evidence-dir unsafe');
ensurePrivateDir(evidenceDir,{acl:defaultAcl(),repoRoot});

const readyPath=path.join(process.env.USERPROFILE||'','SyncNodeEvidence','R536','OWNER_KEYVAULT_READY.json');
let readyMarker=null;
if(fs.existsSync(readyPath)){
 readyMarker=JSON.parse(fs.readFileSync(readyPath,'utf8').replace(/^\uFEFF/,''));
}

const pack=evaluateWindowsPathReusable({readyMarker,modules:R537_WINDOWS_MODULES_PRESENT});
const stamped=writePrivateFileExclusive({
 dir:evidenceDir,
 fileName:`r537-windows-path-reuse-${Date.now()}.json`,
 text:JSON.stringify(pack,null,2)+'\n',
 acl:defaultAcl(),
 repoRoot,
}).file;
const markerPath=path.join(evidenceDir,'WINDOWS_PATH_REUSABLE.json');
if(fs.existsSync(markerPath))fs.unlinkSync(markerPath);
writePrivateFileExclusive({
 dir:evidenceDir,
 fileName:'WINDOWS_PATH_REUSABLE.json',
 text:JSON.stringify({...pack,evidence:path.basename(stamped)},null,2)+'\n',
 acl:defaultAcl(),
 repoRoot,
});
console.log(JSON.stringify({written:stamped,WINDOWS_PATH_REUSABLE:pack.WINDOWS_PATH_REUSABLE,gaps:pack.gaps},null,2));
if(!pack.WINDOWS_PATH_REUSABLE)process.exit(1);
