import * as fs from 'fs';
import * as path from 'path';

type MetricName = 'lines' | 'statements' | 'functions' | 'branches';

interface Counter {
  covered: number;
  total: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function add(counter: Counter, hits: number[]): void {
  counter.total += hits.length;
  counter.covered += hits.filter((hit) => hit > 0).length;
}

function numericValues(value: unknown, label: string): number[] {
  if (!isRecord(value)) {
    throw new Error(`Coverage field "${label}" is malformed`);
  }
  const values = Object.values(value);
  if (!values.every((item) => typeof item === 'number')) {
    throw new Error(`Coverage field "${label}" has non-numeric counters`);
  }
  return values as number[];
}

const coveragePath = path.resolve('coverage.json');
if (!fs.existsSync(coveragePath)) {
  throw new Error(`Coverage data does not exist: ${coveragePath}`);
}
const decoded = JSON.parse(fs.readFileSync(coveragePath, 'utf8')) as unknown;
if (!isRecord(decoded)) {
  throw new Error('Coverage data must be a JSON object');
}

const totals: Record<MetricName, Counter> = {
  lines: { covered: 0, total: 0 },
  statements: { covered: 0, total: 0 },
  functions: { covered: 0, total: 0 },
  branches: { covered: 0, total: 0 },
};

for (const [fileName, rawFile] of Object.entries(decoded)) {
  if (!isRecord(rawFile)) {
    throw new Error(`Coverage entry is malformed: ${fileName}`);
  }
  const statementHits = numericValues(rawFile.s, `${fileName}.s`);
  add(totals.statements, statementHits);
  add(totals.functions, numericValues(rawFile.f, `${fileName}.f`));

  if (!isRecord(rawFile.b)) {
    throw new Error(`Coverage field "${fileName}.b" is malformed`);
  }
  const branchHits = Object.values(rawFile.b).flatMap((value) => {
    if (
      !Array.isArray(value) ||
      !value.every((item) => typeof item === 'number')
    ) {
      throw new Error(`Coverage branch counters are malformed: ${fileName}`);
    }
    return value as number[];
  });
  add(totals.branches, branchHits);

  if (!isRecord(rawFile.statementMap) || !isRecord(rawFile.s)) {
    throw new Error(`Coverage statement map is malformed: ${fileName}`);
  }
  const lineHits = new Map<number, number>();
  for (const [statementId, rawLocation] of Object.entries(
    rawFile.statementMap
  )) {
    if (
      !isRecord(rawLocation) ||
      !isRecord(rawLocation.start) ||
      typeof rawLocation.start.line !== 'number'
    ) {
      throw new Error(`Coverage statement location is malformed: ${fileName}`);
    }
    const hit = rawFile.s[statementId];
    if (typeof hit !== 'number') {
      throw new Error(`Coverage statement counter is missing: ${fileName}`);
    }
    const line = rawLocation.start.line;
    lineHits.set(line, (lineHits.get(line) ?? 0) + hit);
  }
  add(totals.lines, [...lineHits.values()]);
}

const thresholds: Record<MetricName, number> = {
  lines: 100,
  statements: 100,
  functions: 100,
  branches: 100,
};
const failures: string[] = [];
for (const name of Object.keys(thresholds) as MetricName[]) {
  const counter = totals[name];
  const percent =
    counter.total === 0 ? 100 : (counter.covered / counter.total) * 100;
  console.log(
    `${name}: ${percent.toFixed(2)}% (${counter.covered}/${counter.total})`
  );
  if (percent < thresholds[name]) {
    failures.push(
      `${name}: ${percent.toFixed(2)}% < ${thresholds[name].toFixed(2)}%`
    );
  }
}

if (failures.length > 0) {
  throw new Error(`Coverage threshold failed:\n${failures.join('\n')}`);
}
