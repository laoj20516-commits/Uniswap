/**
 * Dump iOS accessibility tree via Appium and refine tronlink-export-selectors.json.
 *
 *   APPIUM_HUB=http://127.0.0.1:4723
 *   R537_UDID=<device-udid>
 *   R537_XCODE_ORG_ID=<team>
 *   node scripts/r537-appium-dump-and-fill.mjs
 */
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTronLinkSelectors} from '../automation/r537/appium-session.mjs';
import {buildXcuiTestCaps,createAppiumW3cDriver} from '../automation/r537/appium-w3c-driver.mjs';
import {defaultAcl,ensurePrivateDir,pathSafetyProblems} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {writePrivateFileExclusive} from '../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';

const pkg=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repoRoot=path.resolve(pkg,'../..');
const evidenceDir=path.resolve(process.env.R537_EVIDENCE||path.join(process.env.USERPROFILE||process.env.HOME,'SyncNodeEvidence','R537'));
if(pathSafetyProblems(evidenceDir,{repoRoot}).length)throw Error('evidence-dir unsafe');
ensurePrivateDir(evidenceDir,{acl:defaultAcl(),repoRoot});

const selectorsPath=process.env.R537_APPIUM_SELECTORS||path.join(evidenceDir,'tronlink-export-selectors.json');
const selectors=loadTronLinkSelectors(selectorsPath);
const hub=process.env.APPIUM_HUB||'http://127.0.0.1:4723';

const KEYWORDS=[
 {key:'meTab',re:/我的|^Me$/i},
 {key:'walletManage',re:/钱包管理|Wallet\s*Manage/i},
 {key:'backupKeystore',re:/备份\s*Keystore|Backup\s*Keystore|备份密钥库|Keystore/i},
 {key:'authGateMarker',re:/密码|Password|验证/i},
];

function extractLabels(xml){
 const labels=[];
 const re=/(?:name|label|value)="([^"]{1,80})"/g;
 let m;
 while((m=re.exec(xml))){
  const t=m[1].trim();
  if(t&&!labels.includes(t))labels.push(t);
 }
 return labels;
}

function pickSelector(labels,re){
 const hit=labels.find(l=>re.test(l));
 if(!hit)return null;
 const escaped=hit.replace(/'/g,"\\'");
 return `-ios predicate string:name == '${escaped}' OR label == '${escaped}'`;
}

const caps=buildXcuiTestCaps(selectors);
let driver=null;
let source='';
let error=null;
try{
 driver=await createAppiumW3cDriver({hub,capabilities:caps});
 await driver.activateApp(selectors.appId);
 // Brief settle for home UI
 await new Promise(r=>setTimeout(r,1500));
 source=await driver.getPageSource();
}catch(e){
 error={code:e.code||'DUMP_FAILED',message:String(e.message||e).slice(0,300)};
}finally{
 if(driver)await driver.deleteSession().catch(()=>{});
}

const labels=source?extractLabels(source):[];
const filled={...selectors};
const matches={};
for(const {key,re} of KEYWORDS){
 const sel=pickSelector(labels,re);
 matches[key]=sel;
 if(sel)filled[key]=sel;
}
if(filled.backupKeystore)filled.exportEntry=filled.backupKeystore;
filled._status=Object.values(matches).some(Boolean)?'DEVICE_TREE_FILLED':'CANDIDATE_IOS_LABELS';
filled._verifiedOnDevice=filled._status==='DEVICE_TREE_FILLED';
filled.updatedAt=new Date().toISOString();
filled.tronLinkVersion=filled.tronLinkVersion||null;

const dumpPath=writePrivateFileExclusive({
 dir:evidenceDir,
 fileName:`r537-page-source-${Date.now()}.xml`,
 text:source||`<!-- dump failed: ${error?.message||'unknown'} -->\n`,
 acl:defaultAcl(),
 repoRoot,
}).file;

writePrivateFileExclusive({
 dir:evidenceDir,
 fileName:'tronlink-export-selectors.json',
 text:JSON.stringify(filled,null,2)+'\n',
 acl:defaultAcl(),
 repoRoot,
});

// Also keep a stamped copy
writePrivateFileExclusive({
 dir:evidenceDir,
 fileName:`tronlink-export-selectors-${Date.now()}.json`,
 text:JSON.stringify({...filled,pageSourceDump:path.basename(dumpPath),dumpError:error},null,2)+'\n',
 acl:defaultAcl(),
 repoRoot,
});

console.log(JSON.stringify({
 ok:!error,
 selectorsPath,
 dumpPath,
 status:filled._status,
 matches,
 labelCount:labels.length,
 error,
 hint:error?'Start Appium on Mac, plug iPhone, set R537_UDID + R537_XCODE_ORG_ID, re-run':'Selectors refined from device tree; next: r537-appium-host-run.mjs',
},null,2));
