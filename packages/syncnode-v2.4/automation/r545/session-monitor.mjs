/**
 * R5.45 session monitor — tracks iCTRL / PWA handoff task states for Windows orchestrator UI.
 */
const STATES = Object.freeze([
  'IDLE',
  'DISCOVERING',
  'ICTRL_READY',
  'ICTRL_NAVIGATING',
  'ICTRL_FAILED',
  'PWA_WAITING_HOLDER',
  'NAV_ONLY_COMPLETE',
  'STOPPED',
]);

export function createSessionMonitor({ now = () => Date.now() } = {}) {
  /** @type {Map<string, object>} */
  const tasks = new Map();

  function ensure(taskId) {
    if (!taskId || typeof taskId !== 'string') throw Error('taskId required');
    if (!tasks.has(taskId)) {
      tasks.set(taskId, { taskId, status: 'IDLE', channel: null, updatedAt: now(), history: [] });
    }
    return tasks.get(taskId);
  }

  function transition(taskId, status, patch = {}) {
    if (!STATES.includes(status)) throw Error(`Unknown status ${status}`);
    const row = ensure(taskId);
    row.status = status;
    row.channel = patch.channel ?? row.channel;
    row.updatedAt = now();
    row.history.push(Object.freeze({ status, at: row.updatedAt, ...patch }));
    return snapshot(taskId);
  }

  function snapshot(taskId) {
    const row = ensure(taskId);
    return Object.freeze({
      taskId: row.taskId,
      status: row.status,
      channel: row.channel,
      updatedAt: row.updatedAt,
      history: Object.freeze([...row.history]),
    });
  }

  function list() {
    return [...tasks.keys()].sort().map(snapshot);
  }

  return { transition, snapshot, list, STATES };
}
