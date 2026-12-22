/**
 * R5.37 Appium navigation line (separate from PWA DeepLink / manual switch).
 *
 * Channel: Mac Appium host → XCUITest Driver → activateApp(bundleId) → selector clicks UI-01…05.
 * Never uses tronlinkoutside:// DeepLink. Never OCR password. Never taps「复制」.
 *
 * PWA DeepLink is a different (legacy/optional) path and must not substitute this line.
 */
import {createAppiumSession,loadTronLinkSelectors} from './appium-session.mjs';
import {runNavOnlyExportNavigation} from './export-navigation.mjs';
import {buildNavOnlyEvidence,buildChannelSnapshot} from './navigation-evidence.mjs';
import {publicTaskView} from './handoff-state.mjs';

export const APPIUM_NAV_LINE='APPIUM_XCUITEST_ACTIVATE_APP';
export const PWA_DEEPLINK_LINE='PWA_TRONLINKOUTSIDE_DEEPLINK'; // not used by this module

/**
 * @param {object} opts
 * @param {object} opts.task handoff task at OWNER_VERIFIED (or TRONLINK_LAUNCHED)
 * @param {object} opts.driver live Appium client
 * @param {object} [opts.selectors]
 * @param {string} [opts.selectorsPath]
 */
export async function runAppiumNavLine({task,driver,selectors=null,selectorsPath=null}={}){
 if(!task)throw Object.assign(Error('handoff task required'),{code:'HANDOFF_TASK'});
 if(!driver)throw Object.assign(Error('Appium driver required for APPIUM_NAV_LINE'),{code:'APPIUM_UNCONFIGURED'});

 const session=createAppiumSession({
  driver,
  selectors:selectors||undefined,
  selectorsPath:selectorsPath||undefined,
 });
 if(!session.ready){
  throw Object.assign(Error(session.note||session.code||'APPIUM_SESSION_REQUIRED'),{code:session.code||'APPIUM_SESSION_REQUIRED'});
 }

 const nav=await runNavOnlyExportNavigation({
  driver:session.driver,
  selectors:session.selectors,
  task,
  expectedOwnerBase58:task.ownerBase58,
 });

 const evidence=buildNavOnlyEvidence(nav,task);
 return {
  line:APPIUM_NAV_LINE,
  deeplinkUsed:false,
  deeplinkLine:PWA_DEEPLINK_LINE,
  note:'Appium activateApp + selectors only; DeepLink is not this line',
  task:publicTaskView(task),
  nav,
  evidence,
  channel:buildChannelSnapshot(evidence),
  wdaBundleId:session.selectors.wdaBundleId||task.wdaBundleId||null,
  automationName:session.automationName,
 };
}

/**
 * Resolve selectors for host scripts (env path or evidence TEMPLATE reject).
 */
export function resolveAppiumSelectors(selectorsPath){
 return loadTronLinkSelectors(selectorsPath);
}
