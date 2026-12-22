import { store, engine } from '../r562-readiness/src/core.mjs';
import { ACCEPTANCE, SERVER_MANAGED_MODE, WALLET_CONNECTED_MODE } from './modes.mjs';
import { runServerManagedLoop } from './managed-loop.mjs';
import { runServerManagedLiveLoop } from './live-loop.mjs';

function sendErr(res, e) {
  const known = [
    'STOPPED', 'PLAN_REJECTED', 'UNKNOWN_OR_CONSUMED', 'BROADCAST_NOT_OPEN',
    'BROADCAST_DISABLED', 'OPERATOR_CONFIRM_REQUIRED', 'CONFIRM_MISMATCH',
    'RECEIPT_FAILED', 'RECEIPT_PENDING', 'SIGNER_UNAVAILABLE', 'CHAIN_UNAVAILABLE',
    'BROADCAST_REJECTED', 'BROADCAST_UNKNOWN',
  ];
  const code = e.code && known.includes(e.code)
    ? e.code
    : (known.includes(e.message) ? e.message : 'REQUEST_FAILED');
  const status = code === 'BROADCAST_DISABLED' || code === 'OPERATOR_CONFIRM_REQUIRED' ? 403 : 400;
  res.status(status).json({ ok: false, error: code, code, PRODUCTION_E2E_SUCCESS: false });
}

/**
 * Mount R5.63 on existing V2.5 (no second :8765 listener).
 */
export function mountR563Api(app, opts = {}) {
  const db = opts.db || store(opts.dataDir);
  const sim = engine(db);
  const getSigner = () => opts.getSignerAddress?.() || null;

  app.get('/api/r563/status', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      edition: 'R5.63-PRODUCTION-INTEGRATION',
      ...sim.status(),
      modes: {
        [SERVER_MANAGED_MODE]: 'dry-run-loop-wired',
        [WALLET_CONNECTED_MODE]: 'existing-v25-delegated',
      },
      signerAddress: getSigner(),
      acceptance: ACCEPTANCE,
      PRODUCTION_E2E_SUCCESS: false,
      liveRun: 'POST /api/r563/managed/run (V25_ALLOW_BROADCAST + I_CONFIRM_NILE_APPROVE_TRANSFERFROM)',
      note: 'preview is dry-run; live run needs confirm token, injected chain adapters, SUCCESS receipts and evidence on disk',
    });
  });

  app.get('/api/r563/audit', (_req, res) => {
    res.json({ ok: true, rows: db.rows().slice(-100), PRODUCTION_E2E_SUCCESS: false });
  });

  app.post('/api/r563/plan', (req, res) => {
    try {
      opts.onlyKeys?.(req.body || {}, ['amount', 'network', 'mode']);
      const created = sim.create(req.body || {});
      res.status(201).json({ ok: true, ...created, PRODUCTION_E2E_SUCCESS: false });
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.post('/api/r563/run', (req, res) => {
    try {
      opts.onlyKeys?.(req.body || {}, ['id']);
      const out = sim.run(req.body?.id);
      res.json({ ok: true, ...out, PRODUCTION_E2E_SUCCESS: false });
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.post('/api/r563/stop', (_req, res) => {
    try {
      sim.stop();
      res.json({ ok: true, ...sim.status(), PRODUCTION_E2E_SUCCESS: false });
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.post('/api/r563/resume', (_req, res) => {
    try {
      sim.resume();
      res.json({ ok: true, ...sim.status(), PRODUCTION_E2E_SUCCESS: false });
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.post('/api/r563/managed/preview', async (req, res) => {
    try {
      opts.onlyKeys?.(req.body || {}, [
        'network', 'mode', 'owner', 'spender', 'recipient', 'token', 'amount', 'amountBaseUnits',
      ]);
      const body = req.body || {};
      const signer = getSigner();
      const owner = body.owner;
      const preview = await runServerManagedLoop({
        plan: {
          ...body,
          mode: body.mode || SERVER_MANAGED_MODE,
          spender: body.spender || signer,
          recipient: body.recipient || owner,
        },
        audit: (event) => db.add('MANAGED', event),
      });
      res.json({
        ok: true,
        mode: WALLET_CONNECTED_MODE === body.mode ? WALLET_CONNECTED_MODE : SERVER_MANAGED_MODE,
        ...preview,
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.post('/api/r563/managed/run', async (req, res) => {
    try {
      opts.onlyKeys?.(req.body || {}, [
        'network', 'mode', 'owner', 'spender', 'recipient', 'token', 'amount', 'amountBaseUnits',
        'approveBroadcast', 'confirmOwner', 'confirmSpender', 'confirmRecipient', 'confirmAmount',
      ]);
      const body = req.body || {};
      const signer = getSigner();
      const owner = body.owner;
      if (typeof opts.createLiveChainApi !== 'function') {
        throw Object.assign(new Error('CHAIN_UNAVAILABLE'), { code: 'CHAIN_UNAVAILABLE' });
      }
      const live = await runServerManagedLiveLoop({
        plan: {
          ...body,
          mode: body.mode || SERVER_MANAGED_MODE,
          spender: body.spender || signer,
          recipient: body.recipient || owner,
        },
        api: opts.createLiveChainApi(),
        env: opts.env || process.env,
        broadcastEnabled: opts.broadcastEnabled === true,
        approveBroadcast: body.approveBroadcast,
        confirmOwner: body.confirmOwner,
        confirmSpender: body.confirmSpender,
        confirmRecipient: body.confirmRecipient,
        confirmAmount: body.confirmAmount,
        audit: (event) => db.add('LIVE', event),
        writeEvidence: opts.writeEvidence,
        evidenceDir: opts.evidenceDir,
      });
      res.json({ ok: true, ...live });
    } catch (e) {
      sendErr(res, e);
    }
  });

  return { db, sim };
}
