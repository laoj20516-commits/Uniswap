import { randomUUID, createHash, timingSafeEqual } from 'node:crypto';
export const STEPS = ['OPEN_TRONLINK','WALLET_SELECTOR','WALLET_DETAILS','BACKUP_ENTRY','KEYSTORE_ENTRY'];
const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
export function createWorkflow({ adapter, clock = () => Date.now(), ttlMs = 120000 }) {
  if (!adapter || typeof adapter.status !== 'function' || typeof adapter.navigate !== 'function') throw Error('ADAPTER_REQUIRED');
  const tasks = new Map(); const usedNonces = new Set();
  return {
    async start({ owner, deviceId, nonce, approved, expiresAt }) {
      if (!approved) throw Error('OWNER_APPROVAL_REQUIRED');
      if (!owner || !deviceId || !nonce) throw Error('MISSING_BINDING');
      if (usedNonces.has(nonce)) throw Error('NONCE_REPLAY');
      if (!Number.isFinite(expiresAt) || expiresAt <= clock() || expiresAt > clock() + ttlMs) throw Error('INVALID_EXPIRY');
      const ready = await adapter.status(deviceId);
      if (!ready?.ready || ready.deviceId !== deviceId) throw Error('ICTRL_NOT_READY');
      usedNonces.add(nonce);
      const id = randomUUID(); const plan = { owner, deviceId, nonce, expiresAt, steps: STEPS };
      const task = { id, owner, deviceId, planHash: hash(plan), state:'RUNNING', completed:[], createdAt:clock() };
      tasks.set(id,task);
      try {
        for (const step of STEPS) {
          if (clock() >= expiresAt) throw Error('AUTH_EXPIRED');
          const result = await adapter.navigate({ deviceId, step, taskId:id, planHash:task.planHash });
          if (!result?.ok || result?.step !== step || result?.deviceId !== deviceId) throw Error('NAVIGATION_NOT_VERIFIED:'+step);
          task.completed.push(step);
        }
        task.state = 'AWAITING_HOLDER_OFFICIAL_CONFIRMATION';
      } catch(e) { task.state='FAILED'; task.error=String(e.message); }
      return { ...task, completed:[...task.completed] };
    },
    get(id) { const t=tasks.get(id); return t ? {...t,completed:[...t.completed]} : null; },
    list() { return [...tasks.values()].map(t=>({ ...t, completed:[...t.completed] })); }
  };
}
