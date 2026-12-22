/**
 * Thin CLI façade: show next step after optional physical nav.
 * Never auto-invokes vault / R548 / R549.
 */
import { planNext, assertNoAutoAdvance, NAV_AWAIT_HOLDER } from '../automation/r564/orchestration.mjs';

const status = process.argv[2] || NAV_AWAIT_HOLDER;
const holderConfirmed = process.argv.includes('--holder-confirmed');
assertNoAutoAdvance({ status, autoAdvance: false, production_e2e_success: false });
const plan = planNext({ navigationStatus: status, holderConfirmed });
console.log(JSON.stringify({ schema: 'syncnode-r564-orchestrate-v1', ...plan }, null, 2));
if (plan.next === 'AWAIT_HOLDER') process.exitCode = 2;
