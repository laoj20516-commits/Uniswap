const { readFileSync } = require('fs');
const { join } = require('path');
/** Workspace path: package `exports` does not expose `src/tokenlist.schema.json`. */
const schema = JSON.parse(
  readFileSync(join(__dirname, '..', '..', 'token-lists', 'src', 'tokenlist.schema.json'), 'utf8'),
);
const { expect } = require('chai');
const { getAddress } = require('@ethersproject/address');
const Ajv = require('ajv');

const packageJson = JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf8'));
const { loadEnvForChainify } = require('../scripts/load-env-for-chainify.cjs');

loadEnvForChainify();

const ajv = new Ajv({ allErrors: true, format: 'full' });
const validator = ajv.compile(schema);
let defaultTokenList;

before(async function () {
  const skipChainify =
    process.env.SKIP_CHAINIFY === '1' || process.env.SKIP_CHAINIFY === 'true';
  // chainify hits many L2 RPCs; offline build stays at 2 min.
  this.timeout(skipChainify ? 120_000 : 600_000);
  const { default: buildList } = await import('../src/buildList.mjs');
  defaultTokenList = await buildList();
});

describe('buildList', () => {
  it('validates', () => {
    expect(validator(defaultTokenList)).to.equal(true);
  });

  it('contains no duplicate addresses', () => {
    const map = {};
    for (let token of defaultTokenList.tokens) {
      const key = `${token.chainId}-${token.address}`;
      expect(typeof map[key]).to.equal('undefined');
      map[key] = true;
    }
  });

  it('contains no duplicate symbols', () => {
    const approvedDuplicateSymbols = ['ust'];
    /** Same (chainId, symbol) with different contract addresses — allowed only when listed here. */
    const approvedDuplicateSymbolKeys = new Set(['1-lit', '501000101-wbtc']);

    const map = {};
    for (let token of defaultTokenList.tokens) {
      let symbol = token.symbol.toLowerCase();
      const chainSymbolKey = `${token.chainId}-${symbol}`;
      if (approvedDuplicateSymbols.includes(symbol) || approvedDuplicateSymbolKeys.has(chainSymbolKey)) {
        continue;
      }
      const key = `${token.chainId}-${symbol}`;
      expect(typeof map[key]).to.equal('undefined', `duplicate symbol: ${symbol}`);
      map[key] = true;
    }
  });

  it('contains no duplicate names', () => {
    const map = {};
    for (let token of defaultTokenList.tokens) {
      const key = `${token.chainId}-${token.name.toLowerCase()}`;
      expect(typeof map[key]).to.equal('undefined', `duplicate name: ${token.name}`);
      map[key] = true;
    }
  });

  it('all addresses are valid and checksummed', () => {
    const SOLANA_CHAIN_ID = 501000101;
    for (let token of defaultTokenList.tokens) {
      if (token.chainId === SOLANA_CHAIN_ID) {
        continue;
      }
      expect(getAddress(token.address)).to.eq(token.address);
    }
  });

  it('version matches package.json', () => {
    expect(packageJson.version).to.match(/^\d+\.\d+\.\d+$/);
    expect(packageJson.version).to.equal(
      `${defaultTokenList.version.major}.${defaultTokenList.version.minor}.${defaultTokenList.version.patch}`,
    );
  });

  it('all tokens have valid decimals', () => {
    for (let token of defaultTokenList.tokens) {
      expect(token.decimals).to.be.a('number');
      expect(token.decimals).to.be.gte(0);
      expect(token.decimals).to.be.lte(18);
    }
  });

  it('adds bridgeInfo to mainnet tokens when chainify runs', () => {
    const skipChainify =
      process.env.SKIP_CHAINIFY === '1' || process.env.SKIP_CHAINIFY === 'true';
    if (skipChainify) {
      return;
    }
    const mainnetWithBridge = defaultTokenList.tokens.filter(
      (t) => t.chainId === 1 && t.extensions?.bridgeInfo,
    );
    expect(
      mainnetWithBridge.length,
      'chainify should populate extensions.bridgeInfo (check MAINNET_RPC_URL / RPC)',
    ).to.be.greaterThan(0);
  });
});
