/**
 * M16. Redacted acceptance report. Device and production rows stay PENDING
 * until real evidence exists. Lab results never flip production flags.
 */

export function buildAuditReport({ lab = null, checkedAt = new Date().toISOString() } = {}) {
  return Object.freeze({
    module: 'SyncNode Universal Wallet Discovery & Compatibility',
    checkedAt,
    PRODUCTION_E2E_SUCCESS: false,
    FINAL_RELEASE: 'BLOCKED',
    claims: Object.freeze({
      catalogMeansInstalled: false,
      qrMeansConnected: false,
      connectedMeansAuthorized: false,
      readsPrivateKeys: false,
      enumeratesIosInstalledApps: false,
    }),
    acceptance: Object.freeze({
      iphoneSafari: 'PENDING',
      iphoneWkWebView: 'PENDING',
      android: 'PENDING',
      windowsChromium: 'PENDING',
      windowsEdge: 'PENDING',
      macSafari: 'PENDING',
      independentLab: lab?.passed === true ? 'LAB_PASS' : 'PENDING',
    }),
    lab: lab ?? null,
  });
}
