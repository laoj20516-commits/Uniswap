/** Capability evidence only: transport availability never implies Apple pairing. */
export function firstPairDiagnostics({ tool = {}, overlay = {}, records = 0, experiment = null } = {}) {
  const peers = Object.values(overlay.Peer || {}).filter(p => String(p.OS).toLowerCase() === 'ios');
  const online = peers.filter(p => p.Online === true);
  const blockers = [];
  if (!tool.pairHostSupported) blockers.push('PAIR_HOST_TOOL_UNAVAILABLE');
  if (overlay.BackendState !== 'Running') blockers.push('WINDOWS_OVERLAY_OFFLINE');
  if (!online.length) blockers.push('NO_ONLINE_IPHONE_IN_OVERLAY');
  return {
    phase: 'R538_FIRST_PAIR_RESEARCH', at: new Date().toISOString(),
    tool: { version: tool.version || null, pairHostSupported: tool.pairHostSupported === true },
    overlay: { running: overlay.BackendState === 'Running', onlinePhoneCount: online.length,
      phoneAddresses: online.flatMap(p => p.TailscaleIPs || []).filter(ip => /^100\./.test(ip)) },
    existingRemoteRecordCount: records,
    gates: { G0DifferentPhysicalNetworks: 'UNVERIFIED', G1PhoneDiscoveredHost: 'UNVERIFIED',
      G2FirstApplePairing: 'UNVERIFIED', G3RecordHandshake: 'UNVERIFIED' },
    experiment, blockers,
    hostPrerequisitesReady: blockers.length === 0,
    firstCrossNetworkPairingVerified: false,
    screenControlReady: false, broadcastAttempted: false,
  };
}
