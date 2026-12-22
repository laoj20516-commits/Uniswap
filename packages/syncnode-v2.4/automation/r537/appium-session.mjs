/**
 * Create / wrap an Appium XCUITest session for R5.37 (no public Funnel exposure).
 * Real device: pass a live WebDriver client. Tests inject a mock driver.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertExportSelectors} from './export-navigation.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));

/**
 * Load selector JSON. Rejects in-repo TEMPLATE with null controls.
 * @param {string} [filePath]
 */
export function loadTronLinkSelectors(filePath){
 const p=filePath||path.join(here,'selectors','tronlink-ios.json');
 const doc=JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
 if(doc._status==='TEMPLATE'||doc.appId==null){
  throw Object.assign(Error('Selectors are TEMPLATE — copy to evidence dir and fill from device tree'),{code:'SELECTORS_TEMPLATE'});
 }
 return assertExportSelectors(doc);
}

/**
 * @param {object} opts
 * @param {object} [opts.driver] existing Appium client
 * @param {object} [opts.selectors]
 * @param {string} [opts.selectorsPath]
 */
export function createAppiumSession({driver=null,selectors=null,selectorsPath=null}={}){
 const sel=selectors||(selectorsPath?loadTronLinkSelectors(selectorsPath):null);
 if(!driver){
  return {
   ready:false,
   driver:null,
   selectors:sel,
   code:'APPIUM_SESSION_REQUIRED',
   note:'Inject a live Appium XCUITest driver (Mac + signed WDA). Do not expose Appium on Funnel.',
  };
 }
 if(!sel)throw Object.assign(Error('Selectors required'),{code:'SELECTORS_REQUIRED'});
 assertExportSelectors(sel);
 return {
  ready:true,
  driver,
  selectors:sel,
  automationName:sel.automationName||'XCUITest',
  platformName:sel.platformName||'iOS',
 };
}
