/**
 * R5.37 Mac Appium host — create W3C session, inject driver, run NAV_ONLY line.
 *
 * Prerequisites (Mac):
 *   - Appium 2 + xcuitest driver listening (default http://127.0.0.1:4723)
 *   - Signed WebDriverAgent / xcodeOrgId
 *   - iPhone USB (udid)
 *   - Evidence selectors: %USERPROFILE%/SyncNodeEvidence/R537/tronlink-export-selectors.json
 *
 *   export R537_UDID=...
 *   export R537_XCODE_ORG_ID=...
 *   export R537_TASK_ID=<optional from PWA>
 *   export R537_ORIGIN=https://...
 *   node scripts/r537-appium-host-run.mjs
 *
 * Never uses tronlinkoutside DeepLink.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {pathToFileURL} from 'node:url';
import {loadTronLinkSelectors} from '../automation/r537/appium-session.mjs';
import {buildXcuiTestCaps,createAppiumW3cDriver} from '../automation/r537/appium-w3c-driver.mjs';

const pkg=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const evidenceDir=path.resolve(process.env.R537_EVIDENCE||path.join(process.env.USERPROFILE||process.env.HOME,'SyncNodeEvidence','R537'));
const selectorsPath=process.env.R537_APPIUM_SELECTORS||path.join(evidenceDir,'tronlink-export-selectors.json');
const hub=process.env.APPIUM_HUB||'http://127.0.0.1:4723';
const dumpFirst=process.env.R537_DUMP_FIRST==='1';

if(!fs.existsSync(selectorsPath)){
 console.error(JSON.stringify({ok:false,code:'SELECTORS_MISSING',selectorsPath},null,2));
 process.exit(2);
}

let selectors;
try{
 selectors=loadTronLinkSelectors(selectorsPath);
}catch(e){
 console.error(JSON.stringify({ok:false,code:e.code||'SELECTORS',message:e.message,selectorsPath},null,2));
 process.exit(2);
}

if(dumpFirst){
 const dump=path.join(pkg,'scripts','r537-appium-dump-and-fill.mjs');
 const {spawnSync}=await import('node:child_process');
 const r=spawnSync(process.execPath,[dump],{stdio:'inherit',env:process.env});
 if(r.status!==0)process.exit(r.status||1);
 selectors=loadTronLinkSelectors(selectorsPath);
}

const caps=buildXcuiTestCaps(selectors);
let driver=null;
try{
 console.error(JSON.stringify({phase:'connecting',hub,appId:selectors.appId,udid:caps['appium:udid']||null},null,2));
 driver=await createAppiumW3cDriver({hub,capabilities:caps});
 globalThis.__R537_APPIUM_DRIVER__=driver;
 process.env.R537_APPIUM_SELECTORS=selectorsPath;
 if(selectors.wdaBundleId)process.env.R537_WDA_BUNDLE_ID=selectors.wdaBundleId;

 const navScript=path.join(pkg,'scripts','r537-appium-export-nav.mjs');
 // Dynamic import runs nav in-process so injected driver is visible.
 await import(pathToFileURL(navScript).href);

 console.log(JSON.stringify({
  ok:true,
  line:'APPIUM_XCUITEST_ACTIVATE_APP',
  deeplinkUsed:false,
  selectorsPath,
  sessionId:driver.sessionId,
  hint:'See SyncNodeEvidence/R537/NAV_ONLY_COMPLETE.json or NAV_EXPORT_PENDING.json',
 },null,2));
}catch(e){
 console.error(JSON.stringify({
  ok:false,
  code:e.code||'HOST_RUN_FAILED',
  message:String(e.message||e).slice(0,400),
  hub,
  selectorsPath,
  hint:'On Mac: appium + xcuitest, cable iPhone, set R537_UDID and R537_XCODE_ORG_ID. Optionally R537_DUMP_FIRST=1.',
 },null,2));
 process.exit(1);
}finally{
 if(driver&&process.env.R537_KEEP_SESSION!=='1'){
  await driver.deleteSession().catch(()=>{});
 }
 delete globalThis.__R537_APPIUM_DRIVER__;
}
