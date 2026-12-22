/**
 * Appium W3C → R5.44 iCTRL controller contract (activateApp / snapshot / find / tap).
 * This is the verified lab bridge until a dedicated iCTRL binary is injected.
 * Does not claim V3 export or realSignatureVerified.
 */
const reject = (code, message) => Object.assign(Error(message), { code });

/**
 * @param {object} opts
 * @param {object} opts.driver Appium W3C driver from createAppiumW3cDriver
 */
export function createAppiumIctrlController({ driver } = {}) {
  if (!driver) throw reject('APPIUM_DRIVER', 'Appium driver required for iCTRL bridge');

  return {
    backend: 'APPIUM_AS_ICTRL_BRIDGE',

    async activateApp({ bundleId } = {}) {
      if (!bundleId || typeof bundleId !== 'string') {
        throw reject('BUNDLE_ID_REQUIRED', 'expectedBundleId / bundleId required');
      }
      if (typeof driver.activateApp !== 'function') {
        throw reject('APPIUM_DRIVER', 'driver.activateApp missing');
      }
      await driver.activateApp(bundleId);
    },

    async snapshot() {
      if (typeof driver.getPageSource !== 'function') {
        throw reject('APPIUM_DRIVER', 'driver.getPageSource missing');
      }
      const source = await driver.getPageSource();
      if (source == null || source === '') {
        throw reject('SCREEN_EVIDENCE_MISSING', 'Empty page source from Appium');
      }
      return Object.freeze({
        source: String(source),
        at: Date.now(),
        kind: 'appium-page-source',
      });
    },

    /**
     * Resolve a TronLink selector against the live session (preferred) or snapshot text.
     */
    async find({ snapshot, selector } = {}) {
      if (!selector || typeof selector !== 'string') return null;
      if (typeof driver.$ === 'function') {
        try {
          const el = driver.$(selector);
          const visible = typeof el.isDisplayed === 'function' ? await el.isDisplayed() : true;
          if (visible) return Object.freeze({ selector, visible: true, via: 'appium-element' });
        } catch {
          /* fall through to snapshot text match */
        }
      }
      const src = snapshot?.source;
      if (typeof src === 'string' && src.length && src.includes(selector.replace(/^~/, ''))) {
        return Object.freeze({ selector, visible: null, via: 'page-source-substring' });
      }
      return null;
    },

    async tap({ match } = {}) {
      if (!match?.selector) throw reject('NAVIGATION_BLOCKED', 'tap requires match.selector');
      if (typeof driver.$ !== 'function') throw reject('APPIUM_DRIVER', 'driver.$ missing');
      await driver.$(match.selector).click();
    },
  };
}

/**
 * Map R5.37 TronLink export selectors → R5.44 navigateToBackupEntry steps.
 */
export function selectorsToIctrlNavSteps(selectors) {
  if (!selectors?.appId) throw reject('SELECTORS_REQUIRED', 'appId required');
  const entry = selectors.exportEntry || selectors.backupKeystore;
  if (!entry) throw reject('SELECTORS_REQUIRED', 'exportEntry or backupKeystore required');

  /** @type {{ name: string, selector: string }[]} */
  const steps = [];
  if (selectors.meTab) steps.push({ name: 'me_tab', selector: selectors.meTab });
  if (selectors.walletManage) steps.push({ name: 'wallet_manage', selector: selectors.walletManage });
  if (selectors.targetWallet) steps.push({ name: 'target_wallet', selector: selectors.targetWallet });
  steps.push({ name: 'backup_keystore_entry', selector: entry });
  return steps;
}
