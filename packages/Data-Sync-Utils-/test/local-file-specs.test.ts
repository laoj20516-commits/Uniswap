import { expect } from 'chai';
import path from 'path';

type LocalFileSpecs = { localFileSpecPaths(packageJson: Record<string, unknown>): string[] };

const { localFileSpecPaths }: LocalFileSpecs = require('../scripts/dev/local-file-specs.cjs');

describe('dist local file: dependencies (scripts/dev/local-file-specs.cjs)', function () {
  it('collects file: specs from dependency fields and resolutions, deduplicated', function () {
    const result = localFileSpecPaths({
      dependencies: { chalk: '4.1.2' },
      devDependencies: { shim: 'file:./tools/shims/globby-tinyglobby' },
      resolutions: {
        'solidity-coverage/globby': 'file:./tools/shims/globby-tinyglobby',
        undici: '6.29.0',
      },
    });

    expect(result).to.deep.equal([path.normalize('tools/shims/globby-tinyglobby')]);
  });

  it('returns [] when package.json has no file: specs or no dependency fields', function () {
    expect(localFileSpecPaths({ resolutions: { undici: '6.29.0' } })).to.deep.equal([]);
    expect(localFileSpecPaths({})).to.deep.equal([]);
  });

  it('rejects file: specs that escape the package root or are absolute', function () {
    expect(() => localFileSpecPaths({ resolutions: { a: 'file:../outside' } })).to.throw(
      'resolutions.a must reference a directory inside the package'
    );
    expect(() =>
      localFileSpecPaths({ dependencies: { b: `file:${path.resolve('tools')}` } })
    ).to.throw('dependencies.b must reference a directory inside the package');
    expect(() => localFileSpecPaths({ devDependencies: { c: 'file:.' } })).to.throw(
      'devDependencies.c must reference a directory inside the package'
    );
  });
});
