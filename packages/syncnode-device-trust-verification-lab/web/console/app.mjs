/**
 * Experimental Vue 3 lab console — does NOT flip DEVICE_TRUST_VERIFIED.
 * L08 panel: Web Crypto evidence display only (no authorization writeback).
 * PWA / WebKit FIELD remain PENDING.
 */
import {createApp, reactive, computed, onMounted} from 'vue';
import {detectBrowserWebCrypto, inspectBrowserLabSnapshot, conflictDemo} from './l08-evidence.mjs';

const state = reactive({
  DEVICE_TRUST_STATUS: 'BOUND',
  DEVICE_TRUST_VERIFIED: false,
  deviceApproval: false,
  ownerAuth: false,
  evidencePresent: true,
  labOnly: true,
  decision: 'NONE',
  reasons: [],
  note: 'Vue3 console is experimental observation UI only.',
  l08: {
    WebCryptoAPI: 'UNKNOWN',
    sha256: '',
    snapshotId: '',
    Contract: 'UNKNOWN',
    findings: [],
    formalVerified: false,
    authorizationGranted: false,
    evidenceStatus: 'NONE',
    environment: 'LAB_ONLY',
  },
  pwa: {
    registered: false,
    cacheName: '',
    PWA_INTEGRATED: false,
    note: 'Experimental SW only — PWA_INTEGRATED stays false until independent FIELD',
  },
});

const formalBlocked = computed(
  () =>
    state.DEVICE_TRUST_VERIFIED !== true ||
    !state.deviceApproval ||
    !state.ownerAuth ||
    !state.labOnly,
);

function classify() {
  const reasons = [];
  if (state.DEVICE_TRUST_STATUS === 'TRUST_VERIFIED' && state.DEVICE_TRUST_VERIFIED === false) {
    reasons.push('STATUS_SUMMARY_FORMAL_SPLIT');
  }
  if (!state.deviceApproval) reasons.push('MISSING_DEVICE_APPROVAL');
  if (!state.ownerAuth) reasons.push('MISSING_OWNER_AUTH');
  if (!state.evidencePresent) reasons.push('MISSING_EVIDENCE');
  if (!state.labOnly) reasons.push('NON_LAB_PATH');
  state.reasons = reasons;
  state.decision = reasons.length === 0 && state.DEVICE_TRUST_VERIFIED ? 'ALLOW' : 'DENY';
  if (!state.deviceApproval || !state.ownerAuth) {
    state.DEVICE_TRUST_VERIFIED = false;
  }
}

async function runL08ConflictDemo() {
  const cap = detectBrowserWebCrypto();
  state.l08.WebCryptoAPI = cap.WebCryptoAPI;
  const result = await inspectBrowserLabSnapshot(conflictDemo);
  state.l08.snapshotId = result.snapshotId || conflictDemo.snapshotId;
  state.l08.sha256 = result.evidenceHash || '';
  state.l08.Contract = result.Contract || (result.status === 'REJECTED' ? 'REJECTED' : 'VALID');
  state.l08.findings = result.findings || [];
  state.l08.formalVerified = false;
  state.l08.authorizationGranted = false;
  state.l08.evidenceStatus = result.status || 'REJECTED';
  state.l08.environment = 'LAB_ONLY';
  state.note =
    'L08 crypto evidence is diagnostic only — authorizationGranted stays false; does NOT flip DEVICE_TRUST_VERIFIED.';
}

async function registerLabPwa() {
  if (!('serviceWorker' in navigator)) {
    state.pwa.note = 'No serviceWorker — PWA lab path unavailable';
    return;
  }
  try {
    const reg = await navigator.serviceWorker.register('./sw.js', {scope: './'});
    state.pwa.registered = Boolean(reg);
    const ready = await navigator.serviceWorker.ready;
    const ch = new MessageChannel();
    const info = await new Promise((resolve) => {
      ch.port1.onmessage = (ev) => resolve(ev.data);
      ready.active?.postMessage({type: 'LAB_CACHE_INFO'}, [ch.port2]);
      setTimeout(() => resolve(null), 1500);
    });
    state.pwa.cacheName = info?.cacheName || 'dt-lab-l08-v1';
    state.pwa.PWA_INTEGRATED = false;
    state.pwa.note =
      'SW registered (lab cache isolation). PWA_INTEGRATED=false until independent FIELD acceptance.';
  } catch (e) {
    state.pwa.registered = false;
    state.pwa.note = `SW register failed: ${String(e?.message || e)}`;
  }
}

const App = {
  setup() {
    onMounted(() => {
      runL08ConflictDemo();
      registerLabPwa();
    });
    return {
      state,
      formalBlocked,
      setStatus(s) {
        state.DEVICE_TRUST_STATUS = s;
        if (s !== 'TRUST_VERIFIED') state.DEVICE_TRUST_VERIFIED = false;
        classify();
      },
      simulateSplit() {
        state.DEVICE_TRUST_STATUS = 'TRUST_VERIFIED';
        state.DEVICE_TRUST_VERIFIED = false;
        classify();
      },
      approve() {
        state.deviceApproval = true;
        classify();
      },
      rejectApproval() {
        state.deviceApproval = false;
        state.DEVICE_TRUST_VERIFIED = false;
        classify();
      },
      owner() {
        state.ownerAuth = true;
        classify();
      },
      tryFormal() {
        state.DEVICE_TRUST_VERIFIED = false;
        state.note = 'Refused: formal DEVICE_TRUST_VERIFIED stays false without independent review.';
        classify();
      },
      rerunL08() {
        return runL08ConflictDemo();
      },
    };
  },
  template: `
    <header>
      <h1 data-testid="vue3-console-title">Device Trust Lab · Vue3 Console</h1>
      <p>
        <span class="badge" data-testid="vue3-status">VUE3_EXPERIMENTAL</span>
        <span class="badge" data-testid="l08-status">L08_WEBCRYPTO</span>
        <span class="badge" data-testid="pwa-status">{{ state.pwa.registered ? 'PWA_LAB_SW' : 'PWA_PENDING' }}</span>
        <span class="badge" data-testid="webkit-status">WEBKIT_L08_LAB≠VERIFIED</span>
      </p>
    </header>
    <main>
      <section class="panel" data-testid="pwa-panel">
        <h2>PWA lab cache isolation (experimental)</h2>
        <p class="flag">SW registered =
          <strong data-testid="pwa-registered">{{ state.pwa.registered }}</strong></p>
        <p class="flag">Cache =
          <strong data-testid="pwa-cache">{{ state.pwa.cacheName || '—' }}</strong></p>
        <p class="flag">PWA_INTEGRATED =
          <strong data-testid="pwa-integrated" class="false">{{ state.pwa.PWA_INTEGRATED }}</strong></p>
        <p data-testid="pwa-note">{{ state.pwa.note }}</p>
      </section>
      <section class="panel" data-testid="l08-panel">
        <h2>L08 Web Crypto evidence (LAB_ONLY)</h2>
        <p class="flag">Web Crypto API =
          <strong data-testid="l08-webcrypto">{{ state.l08.WebCryptoAPI }}</strong></p>
        <p class="flag">SHA-256 =
          <strong data-testid="l08-sha256">{{ state.l08.sha256 || '—' }}</strong></p>
        <p class="flag">Snapshot =
          <strong data-testid="l08-snapshot">{{ state.l08.snapshotId || '—' }}</strong></p>
        <p class="flag">Contract =
          <strong data-testid="l08-contract" :class="state.l08.Contract === 'VALID' ? 'true' : 'false'">
            {{ state.l08.Contract }}
          </strong></p>
        <p class="flag">Findings</p>
        <pre data-testid="l08-findings">{{ state.l08.findings.join('\\n') || '(none)' }}</pre>
        <p class="flag">Formal Trust =
          <strong data-testid="l08-formal" class="false">{{ state.l08.formalVerified }}</strong></p>
        <p class="flag">Authorization =
          <strong data-testid="l08-auth" class="false">NOT_GRANTED</strong>
          (authorizationGranted={{ state.l08.authorizationGranted }})</p>
        <p class="flag">Evidence Status =
          <strong data-testid="l08-evidence-status">{{ state.l08.evidenceStatus }}</strong></p>
        <div class="row">
          <button type="button" data-testid="btn-l08-rerun" @click="rerunL08">Re-run conflict fixture</button>
        </div>
      </section>
      <section class="panel">
        <h2>Formal gates (fail-closed)</h2>
        <p class="flag">DEVICE_TRUST_STATUS = <strong data-testid="status">{{ state.DEVICE_TRUST_STATUS }}</strong></p>
        <p class="flag">DEVICE_TRUST_VERIFIED =
          <strong data-testid="verified" :class="state.DEVICE_TRUST_VERIFIED ? 'true' : 'false'">
            {{ state.DEVICE_TRUST_VERIFIED }}
          </strong>
        </p>
        <p class="flag">decision =
          <strong data-testid="decision">{{ state.decision }}</strong>
        </p>
        <div class="row">
          <button type="button" data-testid="btn-bound" @click="setStatus('BOUND')">BOUND</button>
          <button type="button" data-testid="btn-split" @click="simulateSplit">STATUS/VERIFIED split</button>
          <button type="button" data-testid="btn-approve" @click="approve">DeviceApproval</button>
          <button type="button" data-testid="btn-reject" @click="rejectApproval">Revoke approval</button>
          <button type="button" data-testid="btn-owner" @click="owner">Owner auth</button>
          <button type="button" data-testid="btn-try-formal" @click="tryFormal">Try set formal true (must refuse)</button>
        </div>
      </section>
      <section class="panel">
        <h2>Observe</h2>
        <pre data-testid="reasons">{{ state.reasons.join('\\n') || '(none)' }}</pre>
        <p data-testid="console-note">{{ state.note }}</p>
        <p class="flag">formalBlocked = <span data-testid="formal-blocked">{{ formalBlocked }}</span></p>
      </section>
    </main>
  `,
};

createApp(App).mount('#app');
classify();
