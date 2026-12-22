/** Windows/CI dry-run: load evidence selectors + mock driver → EXPORT_PAGE_READY evidence. */
import fs from 'node:fs';
import path from 'node:path';
import {loadTronLinkSelectors} from '../automation/r537/appium-session.mjs';
import {runAppiumNavLine} from '../automation/r537/appium-nav-line.mjs';
import {createHandoffTask,applyEvent} from '../automation/r537/handoff-state.mjs';
import {buildNavOnlyEvidence} from '../automation/r537/navigation-evidence.mjs';

const evidenceDir=path.resolve(process.env.R537_EVIDENCE||path.join(process.env.USERPROFILE||process.env.HOME,'SyncNodeEvidence','R537'));
const selectorsPath=process.env.R537_APPIUM_SELECTORS||path.join(evidenceDir,'tronlink-export-selectors.json');
const sel=loadTronLinkSelectors(selectorsPath);
const clicks=[];
const driver={
 activateApp:async(id)=>{clicks.push({op:'activate',id});},
 $:(s)=>({
  click:async()=>{clicks.push({op:'click',sel:s});},
  isDisplayed:async()=>true,
 }),
};
const task=createHandoffTask({wdaBundleId:sel.wdaBundleId});
applyEvent(task,'DEVICE_AUTHORIZED',{deviceId:'ab'.repeat(32)});
applyEvent(task,'OWNER_VERIFIED',{ownerBase58:process.env.R537_OWNER_BASE58||'TCbZ6avoQM3istBw1AbyU5598aze5aibwd'});
const out=await runAppiumNavLine({task,driver,selectors:sel});
const pack={
 ...buildNavOnlyEvidence(out.nav,out.task),
 line:out.line,
 deeplinkUsed:false,
 selectorsStatus:sel._status,
 selectorsPath,
 clicks,
 note:'Mock-driver dry-run on this host; Mac r537-appium-host-run.mjs required for real device',
};
const written=path.join(evidenceDir,'NAV_ONLY_DRYRUN_MOCK.json');
fs.writeFileSync(written,JSON.stringify(pack,null,2)+'\n');
console.log(JSON.stringify({ok:true,status:out.task.status,line:out.line,written,clickCount:clicks.length,appId:sel.appId},null,2));
