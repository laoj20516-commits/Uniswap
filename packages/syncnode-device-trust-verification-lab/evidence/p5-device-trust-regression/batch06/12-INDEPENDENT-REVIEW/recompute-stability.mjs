#!/usr/bin/env node
/**
 * Independent recomputation of Batch06 stability statistics from the RAW per-round JSON (reviewer-side; deliberately does not import the
 * author's harness). Usage: node recompute-stability.mjs <ST*.json> [...]
 * For each file: executions, execution failures, rounds, round failures, zero-failure one-sided 95% upper bounds, max event-loop gap,
 * CLI duration range, non-zero CLI exits, bao residue count, security-invariant violations.
 * Compare the output with `summary` inside the file; ANY difference must be reported as a finding.
 * Note: executions inside one round share an event loop and are not independent; the round-level bound is the conservative one.
 */
import fs from 'node:fs';

const ub = (n) => (n > 0 ? 1 - 0.05 ** (1 / n) : null);
for (const file of process.argv.slice(2)) {
  const {rounds, summary} = JSON.parse(fs.readFileSync(file, 'utf8'));
  const execs = rounds.flatMap((r) => r.executions);
  const failedExecs = execs.filter((e) => !(e.ok === true && (e.failed ?? []).length === 0));
  const failedRounds = rounds.filter((r) => r.executions.some((e) => !(e.ok === true && (e.failed ?? []).length === 0)));
  const cli = execs.flatMap((e) => e.cli);
  const mine = {
    file,
    rounds: rounds.length,
    executions: execs.length,
    executionFailures: failedExecs.length,
    roundFailures: failedRounds.length,
    executionUpperBound95: failedExecs.length === 0 ? ub(execs.length) : null,
    roundUpperBound95: failedRounds.length === 0 ? ub(rounds.length) : null,
    maxLoopGapMs: Math.max(...rounds.map((r) => r.eventLoop.maxGapMs)),
    cliDurMs: {min: Math.min(...cli.map((c) => c.durMs)), max: Math.max(...cli.map((c) => c.durMs)), n: cli.length},
    nonZeroCliExits: cli.filter((c) => c.status !== 0).length,
    baoResidues: execs.filter((e) => e.baoResidue).length,
    securityInvariantViolations: execs.filter((e) => !e.securityInvariants).length,
  };
  const diffs = [];
  const cmp = (k, a, b) => {
    if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push({field: k, recomputed: a, authorSummary: b});
  };
  cmp('executions', mine.executions, summary.executions);
  cmp('executionFailures', mine.executionFailures, summary.executionFailures);
  cmp('roundFailures', mine.roundFailures, summary.roundFailures);
  cmp('maxLoopGapMs', mine.maxLoopGapMs, summary.maxLoopGapMs?.max);
  cmp('nonZeroCliExits', mine.nonZeroCliExits, summary.nonZeroCliExits);
  cmp('baoResidues', mine.baoResidues, summary.baoResidues);
  cmp('securityInvariantViolations', mine.securityInvariantViolations, summary.securityInvariantViolations);
  console.log(JSON.stringify({...mine, differencesFromAuthorSummary: diffs}, null, 2));
}
