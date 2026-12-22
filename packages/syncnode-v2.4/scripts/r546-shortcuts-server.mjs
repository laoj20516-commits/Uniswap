#!/usr/bin/env node
/**
 * Standalone R5.46 Shortcuts HTTPS/HTTP server for cross-network start/authorize/status.
 *
 *   $env:SYNCNODE_SHORTCUTS_TOKEN='lab-token'
 *   $env:R546_OWNER_BASE58='T...'   # optional default shown in health only
 *   npm run r546:shortcuts-server
 *
 * Bind: R546_SHORTCUTS_HOST (default 0.0.0.0) · R546_SHORTCUTS_PORT (default 8796)
 * Store: %USERPROFILE%\SyncNodeEvidence\R546\shortcuts-tasks.json
 */
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { mountShortcutsApi } from '../automation/r546/shortcuts-http.mjs';

const host = process.env.R546_SHORTCUTS_HOST || '0.0.0.0';
const port = Number(process.env.R546_SHORTCUTS_PORT || 8796);
const storePath = process.env.R546_SHORTCUTS_STORE
  || path.join(process.env.USERPROFILE || process.env.HOME || '.', 'SyncNodeEvidence', 'R546', 'shortcuts-tasks.json');

fs.mkdirSync(path.dirname(storePath), { recursive: true });

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

app.get('/', (_req, res) => {
  res.json({
    ok: true,
    phase: 'R546_SHORTCUTS',
    endpoints: [
      'GET  /api/shortcuts/health',
      'POST /api/shortcuts/migration/start',
      'POST /api/shortcuts/migration/authorize',
      'GET  /api/shortcuts/migration/:taskId/status',
    ],
    claims: {
      uiAutomation: false,
      replacesR545Ictrl: false,
      crossNetworkStart: true,
    },
  });
});

const { service } = mountShortcutsApi(app, {
  storePath,
  token: process.env.SYNCNODE_SHORTCUTS_TOKEN || '',
});

app.listen(port, host, () => {
  console.log(JSON.stringify({
    ok: true,
    listening: `http://${host}:${port}`,
    storePath,
    tokenRequired: Boolean(process.env.SYNCNODE_SHORTCUTS_TOKEN),
    health: `http://127.0.0.1:${port}/api/shortcuts/health`,
    taskCount: service.health().taskCount,
    hint: 'Point iPhone Shortcuts Get Contents of URL at this host (Tailscale/HTTPS reverse proxy recommended)',
  }, null, 2));
});
