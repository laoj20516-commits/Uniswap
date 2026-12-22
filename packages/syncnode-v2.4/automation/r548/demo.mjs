/**
 * Offline R5.48 demo — bitmap + probe mode (no broadcast, no network).
 */
import { operationsFor, evidenceSkeleton, DEFAULT_OWNER } from './core.mjs';
import { createR548Service } from './service.mjs';

const ops = operationsFor([31]);
const svc = createR548Service({ origin: 'https://example.invalid' });
const health = svc.health();

console.log(JSON.stringify({
  phase: 'R5.48',
  operationsType31: ops,
  type31Byte: ops.slice(6, 8),
  owner: DEFAULT_OWNER,
  health,
  evidence: evidenceSkeleton({ actionId: 'demo' }),
  note: 'Offline demo only. PRODUCTION_E2E_SUCCESS stays false until Nile + Signer S evidence.',
}, null, 2));
