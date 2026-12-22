import { expect } from 'chai';
import { normalizeCoverageCss } from '../scripts/normalize-coverage-report';

describe('coverage report normalization', function () {
  it('removes empty rules while preserving meaningful declarations', function () {
    const input = [
      '.coverage-summary th.pct { }',
      '.coverage-summary td.pct { text-align: right; }',
      '.coverage-summary tfoot td {\t}',
      '.coverage-summary .sorter {',
      '  height: 10px;',
      '}',
      '',
    ].join('\n');

    const result = normalizeCoverageCss(input);

    expect(result.removedRules).to.equal(2);
    expect(result.css).not.to.include('.coverage-summary th.pct');
    expect(result.css).not.to.include('.coverage-summary tfoot td');
    expect(result.css).to.include(
      '.coverage-summary td.pct { text-align: right; }'
    );
    expect(result.css).to.include('.coverage-summary .sorter {\n  height: 10px;');
  });

  it('is idempotent and preserves CRLF line endings', function () {
    const input =
      '.empty { }\r\n.non-empty { color: red; }\r\n/* keep this comment */\r\n';
    const first = normalizeCoverageCss(input);
    const second = normalizeCoverageCss(first.css);

    expect(first.removedRules).to.equal(1);
    expect(second.removedRules).to.equal(0);
    expect(second.css).to.equal(
      '.non-empty { color: red; }\r\n/* keep this comment */\r\n'
    );
  });
});
