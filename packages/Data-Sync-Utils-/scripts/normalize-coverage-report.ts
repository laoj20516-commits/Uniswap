import * as fs from 'fs';
import * as path from 'path';

const EMPTY_RULESET_PATTERN =
  /^[^\S\r\n]*[^{}\r\n]+[^\S\r\n]*\{[^\S\r\n]*\}[^\S\r\n]*(?:\r?\n|$)/gm;

export interface CoverageCssNormalization {
  css: string;
  removedRules: number;
}

/**
 * Removes only syntactically empty, single-line CSS rules emitted by Istanbul.
 * Rules containing declarations, comments, or nested blocks are left unchanged.
 */
export function normalizeCoverageCss(css: string): CoverageCssNormalization {
  let removedRules = 0;
  const normalized = css.replace(EMPTY_RULESET_PATTERN, () => {
    removedRules += 1;
    return '';
  });
  return { css: normalized, removedRules };
}

function main(): void {
  const reportPath = path.resolve('coverage', 'base.css');
  if (!fs.existsSync(reportPath)) {
    throw new Error(`Coverage stylesheet does not exist: ${reportPath}`);
  }

  const original = fs.readFileSync(reportPath, 'utf8');
  const result = normalizeCoverageCss(original);

  if (EMPTY_RULESET_PATTERN.test(result.css)) {
    throw new Error('Coverage stylesheet still contains empty rulesets');
  }

  if (result.removedRules > 0) {
    fs.writeFileSync(reportPath, result.css, 'utf8');
  }

  console.info(
    `Coverage report normalized: removed ${result.removedRules} empty CSS rules`
  );
}

if (require.main === module) {
  main();
}
