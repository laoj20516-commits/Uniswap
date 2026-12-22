/**
 * R5.37 — write Keystore flow map evidence (desktop audit) to SyncNodeEvidence/R537.
 */
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildOfficialExportV3FlowMap} from '../automation/r535/src/v3-acquisition-flow.mjs';
import {defaultAcl,ensurePrivateDir,pathSafetyProblems} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {writePrivateFileExclusive} from '../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';
import fs from 'node:fs';

const pkg=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repoRoot=path.resolve(pkg,'../..');
const evidenceDir=path.resolve(process.env.R537_EVIDENCE||path.join(process.env.USERPROFILE,'SyncNodeEvidence','R537'));
if(pathSafetyProblems(evidenceDir,{repoRoot}).length)throw Error('evidence-dir unsafe');
ensurePrivateDir(evidenceDir,{acl:defaultAcl(),repoRoot});

const pack=buildOfficialExportV3FlowMap();
const stamped=writePrivateFileExclusive({
 dir:evidenceDir,
 fileName:`r537-keystore-flow-${Date.now()}.json`,
 text:JSON.stringify(pack,null,2)+'\n',
 acl:defaultAcl(),
 repoRoot,
}).file;
const marker=path.join(evidenceDir,'KEYSTORE_FLOW_AUDIT.json');
if(fs.existsSync(marker))fs.unlinkSync(marker);
writePrivateFileExclusive({
 dir:evidenceDir,
 fileName:'KEYSTORE_FLOW_AUDIT.json',
 text:JSON.stringify({...pack,evidence:path.basename(stamped)},null,2)+'\n',
 acl:defaultAcl(),
 repoRoot,
});
console.log(JSON.stringify({written:stamped,stages:pack.stages.length},null,2));
