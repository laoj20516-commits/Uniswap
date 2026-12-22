/** Synthetic R5.48-style conflict fixture — LAB_ONLY, no real wallet material. */

export const conflictFixture = {
  environment: 'LAB_ONLY',
  snapshotId: 'LAB-R548-001',
  runtimeStatus: 'TRUST_VERIFIED',
  formalVerified: false,
  frontendStatus: 'INCONSISTENT',
  depositDeviceReady: true,
  depositReady: false,
  summary: 'DEVICE_TRUST_VERIFIED=true',
  authorizationGranted: false,
  broadcastEnabled: false,
};

export const consistentFixture = {
  environment: 'LAB_ONLY',
  snapshotId: 'LAB-R548-002',
  runtimeStatus: 'BOUND',
  formalVerified: false,
  frontendStatus: 'BOUND',
  depositDeviceReady: true,
  depositReady: false,
  summary: 'DEVICE_TRUST_STATUS=BOUND · DEVICE_TRUST_VERIFIED=false · DEPOSIT_DEVICE_READY=true',
  authorizationGranted: false,
  broadcastEnabled: false,
};

export const illegalDepositFixture = {
  environment: 'LAB_ONLY',
  snapshotId: 'LAB-R548-003',
  runtimeStatus: 'BOUND',
  formalVerified: false,
  frontendStatus: 'BOUND',
  depositDeviceReady: false,
  depositReady: true,
  summary: 'DEVICE_TRUST_VERIFIED=false',
  authorizationGranted: false,
  broadcastEnabled: false,
};
