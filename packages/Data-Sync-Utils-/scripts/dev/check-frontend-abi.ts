import { SyncEngineV2ABI } from '../frontend-abi';

if (!Array.isArray(SyncEngineV2ABI) || SyncEngineV2ABI.length < 5) {
  const kind = Array.isArray(SyncEngineV2ABI)
    ? SyncEngineV2ABI.length
    : typeof SyncEngineV2ABI;
  throw new Error(`SyncEngineV2ABI missing/too small (got ${kind})`);
}

console.log(`frontend-abi ok entries=${SyncEngineV2ABI.length}`);
