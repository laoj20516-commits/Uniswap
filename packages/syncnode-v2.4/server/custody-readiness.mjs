/** Status only: receives normalized public identities, never credentials. */
export function custodyReadiness({owner, vaultOwner, configured, backupReady, deviceBound, enabled}) {
  let state;
  if (!enabled) state='CUSTODY_UNAVAILABLE';
  else if (configured && (!vaultOwner || vaultOwner!==owner)) state='VAULT_OWNER_CONFLICT';
  else if (configured) state='AWAIT_EXPLICIT_UNLOCK';
  else if (!deviceBound) state='AWAIT_DEVICE_BINDING';
  else if (!backupReady) state='AWAIT_OFFICIAL_V3_HANDOFF';
  else state='READY_FOR_EXPLICIT_CUSTODY_CONSENT';
  return {state,owner,canInitialize:state==='READY_FOR_EXPLICIT_CUSTODY_CONSENT',
    canUnlock:state==='AWAIT_EXPLICIT_UNLOCK',canOverwrite:false,
    productionE2eSuccess:false,broadcastAttempted:false};
}
