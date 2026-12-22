import assert from 'node:assert/strict';
import test from 'node:test';
import {runSqliteLabCases, sqliteDoesNotFlipFormal} from '../src/p06/sqlite-lab.mjs';

test('U06: SQLite lab cases all pass (persist/tx/isolation/recovery + formal gate)', () => {
  const r = runSqliteLabCases();
  assert.equal(r.ok, true, JSON.stringify(r.cases.filter((c) => !c.pass)));
  assert.ok(r.cases.length >= 10);
  assert.equal(r.formalPassAdded, false);
});

test('U06: persistence alone keeps DEVICE_TRUST_VERIFIED false', () => {
  const g = sqliteDoesNotFlipFormal({persisted: true});
  assert.equal(g.persisted, true);
  assert.equal(g.DEVICE_TRUST_VERIFIED, false);
});
