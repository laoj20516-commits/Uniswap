import { after, before } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function isolateWorkflowArtifacts() {
  let dir;
  const previous = new Map();
  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-v25-browser-'));
    const locations = {
      R564_EVIDENCE: 'evidence',
      SYNCNODE_R548_STORE: 'r548.json',
      R546_SHORTCUTS_STORE: 'r546.json',
      SYNCNODE_ICTRL_ANNOUNCE_STORE: 'announcements.json',
    };
    for (const [name, file] of Object.entries(locations)) {
      previous.set(name, process.env[name]);
      process.env[name] = path.join(dir, file);
    }
  });
  after(() => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });
  return () => dir;
}
