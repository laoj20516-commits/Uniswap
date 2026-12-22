import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAppiumIctrlController,
  selectorsToIctrlNavSteps,
  createNavigateTronLink,
} from '../index.mjs';
import { navigateToBackupEntry } from '../../../../syncnode-r544-integrated/src/iphone.mjs';

test('should map TronLink selectors to R5.44 iCTRL nav steps', () => {
  const steps = selectorsToIctrlNavSteps({
    appId: 'com.tronlink.hdwallet',
    meTab: '~me',
    walletManage: '~manage',
    backupKeystore: '~backup',
  });
  assert.deepEqual(steps.map((s) => s.name), ['me_tab', 'wallet_manage', 'backup_keystore_entry']);
});

test('should drive R5.44 navigateToBackupEntry through Appium controller contract', async () => {
  const clicks = [];
  const driver = {
    activateApp: async (id) => { clicks.push(['activate', id]); },
    getPageSource: async () => '<XCUIElementTypeStaticText name="backup"/>',
    $: (sel) => ({
      isDisplayed: async () => true,
      click: async () => { clicks.push(['tap', sel]); },
    }),
  };
  const controller = createAppiumIctrlController({ driver });
  const out = await navigateToBackupEntry({
    controller,
    session: { verified: true, deviceId: 'udid-1' },
    expectedBundleId: 'com.tronlink.hdwallet',
    steps: [{ name: 'backup', selector: '~backup' }],
  });
  assert.equal(out.status, 'BACKUP_ENTRY_REACHED_UNVERIFIED');
  assert.equal(out.evidence[0].matched, true);
  assert.deepEqual(clicks[0], ['activate', 'com.tronlink.hdwallet']);
  assert.deepEqual(clicks[1], ['tap', '~backup']);
});

test('should complete navigateTronLink via opt-in Appium lab backend without claiming V3', async () => {
  const navigateTronLink = createNavigateTronLink({
    backend: 'appium',
    iosVersion: '18.0',
    navMode: 'r544',
    selectors: { appId: 'com.tronlink.hdwallet', backupKeystore: '~backup' },
    createDriver: async () => ({
      deleteSession: async () => {},
      activateApp: async () => {},
      getPageSource: async () => '<root/>',
      $: () => ({ isDisplayed: async () => true, click: async () => {} }),
    }),
    buildCaps: () => ({ platformName: 'iOS' }),
    navigateToBackupEntry,
  });
  const out = await navigateTronLink(
    { taskId: 't1', ownerAddress: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd' },
    { deviceId: 'udid', udid: 'udid', paired: true, verified: true },
  );
  assert.equal(out.NAV_ONLY_COMPLETE, true);
  assert.equal(out.ok, true);
  assert.equal(out.V3_EXPORT_SUCCESS, false);
  assert.equal(out.backend, 'APPIUM_LAB_ONLY');
  assert.equal(out.r544Status, 'BACKUP_ENTRY_REACHED_UNVERIFIED');
});

test('should refuse nav when control session is not verified', async () => {
  const navigateTronLink = createNavigateTronLink({
    backend: 'ictrl',
    ictrlBaseUrl: 'http://ictrl.test',
    selectors: { appId: 'com.tronlink.hdwallet', backupKeystore: '~backup' },
  });
  await assert.rejects(
    () => navigateTronLink(
      { taskId: 't1', ownerAddress: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd' },
      { deviceId: 'udid', udid: 'udid', paired: true, verified: false },
    ),
    (err) => err?.code === 'ICTRL_SESSION_UNVERIFIED',
  );
});
