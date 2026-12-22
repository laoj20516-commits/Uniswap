import { expect } from 'chai';
import path from 'path';
import {
  PRODUCTION_COMPILER,
  collectCompilerDrift,
  findCompilerDrift,
  findOpenZeppelinDrift,
  observeBuildInfo,
  observeFoundryProfile,
} from '../scripts/check-compiler-settings';

function buildInfo(overrides: { solcVersion?: unknown; evmVersion?: unknown; enabled?: unknown; runs?: unknown } = {}) {
  return {
    solcVersion: overrides.solcVersion ?? '0.8.26',
    input: {
      settings: {
        evmVersion: overrides.evmVersion ?? 'cancun',
        optimizer: { enabled: overrides.enabled ?? true, runs: overrides.runs ?? 200 },
      },
    },
  };
}

describe('compiler settings gate', function () {
  it('should pass the build-info and foundry.toml this repository produces', function () {
    // `yarn coverage` recompiles with instrumented settings; CI gates the real build via `yarn compiler:check`.
    if (process.env.SOLIDITY_COVERAGE === 'true') this.skip();
    expect(collectCompilerDrift(path.resolve(__dirname, '..'))).to.deep.equal([]);
  });

  it('should report every build-info field that leaves the production pins', function () {
    const legacy = buildInfo({ solcVersion: '0.8.22', evmVersion: 'paris', enabled: false, runs: 1000 });
    const drift = findCompilerDrift([
      observeBuildInfo(buildInfo(), 'ok.json'),
      observeBuildInfo(legacy, 'old.json'),
    ]);

    expect(drift).to.deep.equal([
      'old.json: solc is 0.8.22, expected 0.8.26',
      'old.json: evmVersion is paris, expected cancun',
      'old.json: optimizerEnabled is false, expected true',
      'old.json: optimizerRuns is 1000, expected 200',
    ]);
  });

  it('should treat a missing or malformed build-info setting as drift instead of a pass', function () {
    expect(findCompilerDrift([observeBuildInfo({}, 'empty.json')])).to.have.length(4);
    expect(findCompilerDrift([observeBuildInfo(buildInfo({ runs: '200' }), 'string-runs.json')])).to.deep.equal([
      'string-runs.json: optimizerRuns is undefined, expected 200',
    ]);
  });

  it('should read only [profile.default] from foundry.toml', function () {
    const toml = [
      '[profile.default]',
      'solc = "0.8.26" # pinned',
      'evm_version = "cancun"',
      'optimizer = true',
      'optimizer_runs = 200',
      '[profile.ci]',
      'solc = "0.8.20"',
      'optimizer_runs = 1',
    ].join('\n');

    expect(observeFoundryProfile(toml, 'foundry.toml')).to.deep.equal({
      source: 'foundry.toml',
      solc: PRODUCTION_COMPILER.solc,
      evmVersion: 'cancun',
      optimizerEnabled: true,
      optimizerRuns: 200,
    });
    expect(findCompilerDrift([observeFoundryProfile('[profile.default]\nsolc = "0.8.26"', 'foundry.toml')]))
      .to.deep.equal([
        'foundry.toml: evmVersion is undefined, expected cancun',
        'foundry.toml: optimizerEnabled is undefined, expected true',
        'foundry.toml: optimizerRuns is undefined, expected 200',
      ]);
  });

  it('should require the exact OpenZeppelin release both declared and installed', function () {
    const pinned = {
      '@openzeppelin/contracts': '5.6.1',
      '@openzeppelin/contracts-upgradeable': '5.6.1',
    };

    expect(findOpenZeppelinDrift(pinned, pinned)).to.deep.equal([]);
    expect(findOpenZeppelinDrift(
      { ...pinned, '@openzeppelin/contracts': '^5.6.1' },
      { ...pinned, '@openzeppelin/contracts-upgradeable': '5.4.0' }
    )).to.deep.equal([
      'package.json: @openzeppelin/contracts is ^5.6.1, expected exact 5.6.1',
      'node_modules: @openzeppelin/contracts-upgradeable is 5.4.0, expected 5.6.1',
    ]);
  });
});
