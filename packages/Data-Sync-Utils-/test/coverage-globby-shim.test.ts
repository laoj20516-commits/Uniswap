import { expect } from 'chai';
import { readFileSync } from 'fs';
import path from 'path';

type NomiclabsUtils = { getTestFilePaths(files: string): string[] };

// `hardhat coverage --testfiles <glob>` resolves files through this helper, which calls globby.sync.
const nomiclabsUtils: NomiclabsUtils = require('solidity-coverage/plugins/resources/nomiclabs.utils');

const toPosix = (file: string): string => file.split(path.sep).join('/');

describe('solidity-coverage globby shim (tools/shims/globby-tinyglobby)', function () {
  it('resolves globby for solidity-coverage to the local tinyglobby shim', function () {
    const coverageDir = path.dirname(require.resolve('solidity-coverage/package.json'));
    const globbyManifest = require.resolve('globby/package.json', { paths: [coverageDir] });
    const manifest: { version: string } = JSON.parse(readFileSync(globbyManifest, 'utf8'));

    expect(manifest.version).to.include('tinyglobby-shim');
  });

  it('returns a relative test file for an exact relative path', function () {
    expect(nomiclabsUtils.getTestFilePaths('test/coverage-report.test.ts')).to.deep.equal([
      'test/coverage-report.test.ts',
    ]);
  });

  it('expands wildcard and brace patterns', function () {
    expect(nomiclabsUtils.getTestFilePaths('test/*-shim.test.ts')).to.deep.equal([
      'test/coverage-globby-shim.test.ts',
    ]);
    expect(
      nomiclabsUtils.getTestFilePaths('test/{coverage-report,node-session}.test.ts').sort()
    ).to.deep.equal(['test/coverage-report.test.ts', 'test/node-session.test.ts']);
  });

  it('returns absolute paths for an absolute pattern with native separators', function () {
    const absolute = path.join(process.cwd(), 'test', 'coverage-report.test.ts');

    expect(nomiclabsUtils.getTestFilePaths(absolute).map(toPosix)).to.deep.equal([toPosix(absolute)]);
  });

  it('drops non-JS/TS matches and returns [] when nothing matches', function () {
    expect(nomiclabsUtils.getTestFilePaths('test/DataNode.t.sol')).to.deep.equal([]);
    expect(nomiclabsUtils.getTestFilePaths('test/does-not-exist-*.test.ts')).to.deep.equal([]);
  });
});
