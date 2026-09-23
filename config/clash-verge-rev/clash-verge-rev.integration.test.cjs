/**
 * Integration tests for `config/clash-verge-rev`: real `js-yaml` parse, real `vm` execution of repo scripts,
 * real filesystem + PowerShell for sync script. No Jest mocks of `main` / YAML / fs.
 *
 * Run: `yarn test:clash-verge-rev` (repo root) = VM tests + Mihomo live (auto-read Verge `config.yaml`; use `MIHOMO_LIVE=0` to skip live). VM-only: `yarn test:clash-verge-rev:vm`.
 * DNS：剔除 `tls`/`https` 到 1.1.1.1/8.8.8.8 等字面 IP（减 DoT :853 走代理）；国内模板下补 `dns.fallback` 223/119（与订阅已有 fallback 去重合并）。
 * Push scripts to Verge: `yarn sync:clash-verge-rev` (or `sync-to-verge.ps1`).
 */
'use strict'

const { spawnSync } = require('node:child_process')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { test, describe } = require('node:test')
const vm = require('node:vm')

const yaml = require('js-yaml')
const {
  parseVergeHead,
  parseVergeHeadFromText,
  normalizeControllerUrl,
} = require('./mihomo-runtime-from-verge.cjs')

const DIR = __dirname
const FIXTURE_YAML = path.join(DIR, 'fixtures', 'merged-mihomo-profile.yaml')
/** Sanitized from real %AppData%\\…\\profiles\\R535uqRZq6rB.yaml via `yarn sanitizer:clash-verge-yaml` */
const FIXTURE_APPDATA_SANITIZED = path.join(DIR, 'fixtures', 'R535-from-appdata.sanitized.yaml')
const SCRIPT_SWMQ = path.join(DIR, 'profiles', 'swmqCVqEyh6Z.js')
const SCRIPT_GLOBAL = path.join(DIR, 'profiles', 'Script.js')
const MERGE_YAML = path.join(DIR, 'profiles', 'Merge.yaml')
const SYNC_PS1 = path.join(DIR, 'sync-to-verge.ps1')
const SYNC_CJS = path.join(DIR, 'tools', 'sync-to-verge.cjs')
const { mergeYamlChecks } = require('./tools/merge-yaml-checks.cjs')

function loadFixtureConfig() {
  const text = fs.readFileSync(FIXTURE_YAML, 'utf8')
  return yaml.load(text)
}

function cloneConfig(c) {
  return JSON.parse(JSON.stringify(c))
}

/** Load the Verge profile script from disk and return the real `main` function (no mock). */
function loadMainFromScriptFile(scriptPath, vmGlobals) {
  const code = fs.readFileSync(scriptPath, 'utf8')
  const ctx = vm.createContext(Object.assign({ console }, vmGlobals || {}))
  vm.runInContext(code, ctx, { filename: scriptPath })
  assert.equal(
    typeof ctx.main,
    'function',
    `${path.basename(scriptPath)} should define global main(config)`,
  )
  return ctx.main
}

function findRuleLine(rules, predicate) {
  assert.ok(Array.isArray(rules))
  const hit = rules.find(predicate)
  assert.ok(
    hit,
    `expected a rule line matching predicate; first rules: ${JSON.stringify(rules.slice(0, 8))}`,
  )
  return hit
}

function assertCloudflareProbeReplaced(groups) {
  const lb = groups.find((g) => g && g.name === '♻️自动选择')
  assert.ok(lb)
  assert.match(String(lb.url), /gstatic\.com\/generate_204/)
  assert.ok(!lb.lazy)
  assert.ok(!lb.timeout || lb.timeout >= 10000)

  const fb = groups.find((g) => g && g.name === '🔯故障转移')
  assert.ok(fb)
  assert.match(String(fb.url), /gstatic\.com\/generate_204/)
  assert.ok(!fb.lazy)
}

function assertNoCloudflareGenerate204Probes(groups) {
  for (const g of groups) {
    if (!g || g.url == null) continue
    const url = String(g.url)
    if (/generate_204/i.test(url) && /cloudflare/i.test(url)) {
      assert.fail(`group ${g.name} still uses cloudflare probe: ${url}`)
    }
  }
}

function assertCursorAutoStreamSafeWhenPresent(groups) {
  const cur = groups.find((g) => g && g.name === 'CURSOR_AUTO')
  if (!cur || !Array.isArray(cur.proxies)) return
  assert.ok(!cur.proxies.some((n) => /anytls|tuic/i.test(String(n))))
  assert.ok(
    !cur.proxies.some((n) => String(n).toUpperCase() === 'DIRECT'),
    'CURSOR_AUTO must not include DIRECT (url-test would pick it and break dev/browser on CN networks)',
  )
}

function assertCursorStreamNoDirectWhenPresent(groups) {
  const cs = groups.find((g) => g && g.name === 'CURSOR_STREAM')
  if (!cs || !Array.isArray(cs.proxies)) return
  assert.ok(
    !cs.proxies.some((n) => String(n).toUpperCase() === 'DIRECT'),
    'CURSOR_STREAM must not include DIRECT (TUN fake-ip buffers Chat/Agent SSE)',
  )
}

function isLikelyMixedRelayName(name) {
  return /[（(]\s*M\s*[）)]/i.test(String(name))
}

function assertNoMieruOrMixedRelayProxies(config) {
  const proxies = config && config.proxies
  assert.ok(Array.isArray(proxies))
  for (const px of proxies) {
    if (!px) continue
    assert.notEqual(String(px.type || '').toLowerCase(), 'mieru', `mieru proxy should be pruned: ${px.name}`)
    assert.ok(!isLikelyMixedRelayName(px.name), `(M) proxy should be pruned: ${px.name}`)
  }
}

function assertNoMixedRelayInHealthCheckGroups(groups) {
  for (const g of groups) {
    if (!g || (g.type !== 'url-test' && g.type !== 'fallback')) continue
    if (!Array.isArray(g.proxies)) continue
    for (const n of g.proxies) {
      assert.ok(!isLikelyMixedRelayName(n), `group ${g.name} still lists (M) proxy: ${n}`)
    }
  }
}

function assertMixedRelayStrippedFromSelectGroups(groups) {
  for (const g of groups) {
    if (!g || g.type !== 'select' || g.name === 'M') continue
    if (!Array.isArray(g.proxies)) continue
    for (const n of g.proxies) {
      assert.ok(!isLikelyMixedRelayName(n), `select ${g.name} still lists (M) leaf: ${n}`)
    }
  }
}

function assertChinaSafeDns(out) {
  const dns = out.dns
  assert.ok(dns)
  assert.equal(dns['respect-rules'], false)
  assert.equal(dns.ipv6, false)
  assert.equal(out.ipv6, false)
  assert.ok(!String(dns.nameserver.join('\n')).includes('8.8.8.8'))
  assert.ok(!String(dns['default-nameserver'].join('\n')).includes('system'))
  const match = out.rules.find((r) => typeof r === 'string' && r.startsWith('MATCH,'))
  assert.ok(match)
  assert.ok(!String(match).endsWith(',GLOBAL'))
  assert.ok(!String(match).endsWith(',CURSOR_AUTO'))
}

function defaultAppDataSubscriptionPath() {
  return path.join(
    os.homedir(),
    'AppData',
    'Roaming',
    'io.github.clash-verge-rev.clash-verge-rev',
    'profiles',
    'R535uqRZq6rB.yaml',
  )
}

describe('mihomo-runtime-from-verge (parse only)', () => {
  test('parseVergeHead extracts controller, mixed-port, secret from Verge-style header', () => {
    const text =
      'mixed-port: 7897\n' +
      "external-controller: '127.0.0.1:9097'\n" +
      'secret: testsecretvalue\n' +
      'mode: rule\n'
    const o = parseVergeHead(text)
    assert.ok(o)
    assert.equal(o.controller, 'http://127.0.0.1:9097')
    assert.equal(o.mixedPort, 7897)
    assert.equal(o.secret, 'testsecretvalue')
    assert.equal(o.bindHost, '127.0.0.1')
  })

  test('parseVergeHeadFromText: real Verge head order (mixed-port before external-controller) + port/socks', () => {
    const text =
      '# Generated by Clash Verge\n\n' +
      'mixed-port: 7897\n' +
      'socks-port: 7898\n' +
      'port: 7899\n' +
      'log-level: info\n' +
      'external-controller: 127.0.0.1:9097\n' +
      'tun:\n' +
      '  enable: false\n' +
      'secret: fixturesecret\n'
    const o = parseVergeHeadFromText(text, '/fake/config.yaml')
    assert.ok(o)
    assert.equal(o.controller, 'http://127.0.0.1:9097')
    assert.equal(o.mixedPort, 7897)
    assert.equal(o.port, 7899)
    assert.equal(o.socksPort, 7898)
    assert.equal(o.secret, 'fixturesecret')
    assert.equal(o.sourcePath, '/fake/config.yaml')
  })

  test('parseRootScalar strips inline YAML comments', () => {
    const text = 'mixed-port: 7897 # main listener\nexternal-controller: 127.0.0.1:9097\n'
    const o = parseVergeHeadFromText(text, 'x')
    assert.ok(o)
    assert.equal(o.mixedPort, 7897)
  })

  test('parseVergeHeadFromText: full head YAML — external-controller 0.0.0.0:port + mixed-port', () => {
    const text =
      'mode: rule\n' +
      'log-level: info\n' +
      'mixed-port: 17701\n' +
      'external-controller: 0.0.0.0:19097\n' +
      'secret: e2e-zero-bind\n'
    const o = parseVergeHeadFromText(text, '/e2e/verge-zeros.yaml')
    assert.ok(o)
    assert.equal(o.controller, 'http://127.0.0.1:19097')
    assert.equal(o.mixedPort, 17701)
    assert.equal(o.secret, 'e2e-zero-bind')
    assert.equal(o.bindHost, '127.0.0.1')
    assert.equal(o.sourcePath, '/e2e/verge-zeros.yaml')
  })

  test('parseVergeHeadFromText: full head YAML — external-controller [::]:port + mixed-port', () => {
    const text =
      'port: 17710\n' +
      'mixed-port: 17702\n' +
      'external-controller: [::]:19098\n' +
      'mode: global\n' +
      'secret: e2e-v6-all\n'
    const o = parseVergeHeadFromText(text, '/e2e/verge-v6all.yaml')
    assert.ok(o)
    assert.equal(o.controller, 'http://127.0.0.1:19098')
    assert.equal(o.mixedPort, 17702)
    assert.equal(o.port, 17710)
    assert.equal(o.secret, 'e2e-v6-all')
    assert.equal(o.bindHost, '127.0.0.1')
    assert.equal(o.sourcePath, '/e2e/verge-v6all.yaml')
  })

  test('normalizeControllerUrl maps *:port to loopback', () => {
    assert.equal(normalizeControllerUrl('*:9097'), 'http://127.0.0.1:9097')
    assert.equal(normalizeControllerUrl('https://example.com:443'), 'https://example.com:443')
  })

  test('normalizeControllerUrl maps 0.0.0.0:port to loopback', () => {
    assert.equal(normalizeControllerUrl('0.0.0.0:9097'), 'http://127.0.0.1:9097')
  })

  test('normalizeControllerUrl maps [::]:port to loopback', () => {
    assert.equal(normalizeControllerUrl('[::]:9097'), 'http://127.0.0.1:9097')
  })
})

describe('Clash Verge Rev profile scripts (real vm + yaml fixture)', () => {
  for (const scriptPath of [SCRIPT_SWMQ, SCRIPT_GLOBAL]) {
    test(`${path.basename(
      scriptPath,
    )}: api.bilibili.com before bilibili.com DIRECT; youtubei before google.com; tiktokv.com before chrome.exe`, () => {
      const main = loadMainFromScriptFile(scriptPath)
      const out = main(cloneConfig(loadFixtureConfig()), 'integration')
      const { rules } = out
      assert.ok(
        typeof rules[0] === 'string' && rules[0].startsWith('IP-CIDR,169.254.169.254/32,REJECT'),
        'Azure IMDS link-local should be first rule (REJECT before subscription IPCIDR/DIRECT)',
      )
      const apiIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN,api.bilibili.com,'),
      )
      const directIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,bilibili.com,DIRECT'),
      )
      assert.ok(apiIdx >= 0 && directIdx >= 0)
      assert.ok(apiIdx < directIdx, 'api.bilibili.com must precede bilibili.com DIRECT')

      const api2RuleIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN,api2.cursor.sh,'),
      )
      const agentApi5RuleIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN,agent.api5.cursor.sh,'),
      )
      const knowledgeMcpRuleIdx = rules.findIndex((r) =>
        typeof r === 'string' ? r.startsWith('DOMAIN,knowledge-mcp.global.api.aws,') : false,
      )
      const cursorShIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,cursor.sh,'),
      )
      const cursorProcIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('PROCESS-NAME,cursor.exe,'),
      )
      const nodeProcIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('PROCESS-NAME,node.exe,'),
      )
      const api2Line = api2RuleIdx >= 0 ? rules[api2RuleIdx] : ''
      const agentLine = agentApi5RuleIdx >= 0 ? rules[agentApi5RuleIdx] : ''
      assert.ok(
        api2RuleIdx >= 0 && cursorShIdx >= 0 && api2RuleIdx < cursorShIdx,
        'api2.cursor.sh explicit rule must precede DOMAIN-SUFFIX,cursor.sh',
      )
      assert.ok(
        typeof api2Line === 'string' && String(api2Line).endsWith(',CURSOR_FIX_AUTO'),
        'api2.cursor.sh should use CURSOR_FIX_AUTO Hy2 pool (avoid TUN DIRECT SSE buffering)',
      )
      assert.ok(
        typeof agentLine === 'string' && String(agentLine).endsWith(',CURSOR_FIX_AUTO'),
        'agent.api5.cursor.sh should use CURSOR_FIX_AUTO for Agent SSE',
      )
      const knowledgeLine =
        knowledgeMcpRuleIdx >= 0 ? rules[knowledgeMcpRuleIdx] : ''
      assert.ok(
        typeof knowledgeLine === 'string' && String(knowledgeLine).endsWith(',CURSOR_STREAM'),
        'knowledge-mcp.global.api.aws should use CURSOR_STREAM',
      )
      assert.ok(knowledgeMcpRuleIdx >= 0, 'knowledge-mcp.global.api.aws explicit rule must exist')
      assert.ok(
        cursorProcIdx >= 0 && api2RuleIdx < cursorProcIdx && knowledgeMcpRuleIdx < cursorProcIdx,
        'Cursor DOMAIN rules must precede PROCESS-NAME,cursor.exe',
      )
      const ipfsIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,cloudflare-ipfs.com,'),
      )
      const jupIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN,price.jup.ag,'),
      )
      assert.ok(
        ipfsIdx >= 0 && jupIdx >= 0,
        'IPFS/Jupiter explicit rules should exist for node.exe bypass',
      )
      if (nodeProcIdx >= 0) {
        assert.ok(
          ipfsIdx < nodeProcIdx && jupIdx < nodeProcIdx,
          'IPFS/Jupiter rules must precede PROCESS-NAME,node.exe',
        )
      }

      const ytIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.includes('youtubei.googleapis.com'),
      )
      const gemIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.includes('gemini.google.com'),
      )
      const googleIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,google.com,'),
      )
      assert.ok(ytIdx >= 0 && gemIdx >= 0 && googleIdx >= 0)
      assert.ok(ytIdx < googleIdx)
      assert.ok(gemIdx < googleIdx)

      const tvIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,tiktokv.com,'),
      )
      const ttwsIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,ttwstatic.com,'),
      )
      const chromeIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('PROCESS-NAME,chrome.exe,'),
      )
      assert.ok(tvIdx >= 0 && chromeIdx >= 0)
      assert.ok(
        tvIdx < chromeIdx,
        'mcs-sg.tiktokv.com must not fall through to PROCESS-NAME,chrome.exe',
      )
      assert.ok(
        ttwsIdx >= 0 && ttwsIdx < chromeIdx,
        'ttwstatic.com must precede PROCESS-NAME,chrome.exe',
      )

      const boIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,byteoversea.com,'),
      )
      assert.ok(
        boIdx >= 0 && boIdx < chromeIdx,
        'byteoversea.com must precede PROCESS-NAME,chrome.exe',
      )

      const tiktokComLine = rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,tiktok.com,'),
      )
      const boLine = rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,byteoversea.com,'),
      )
      assert.ok(tiktokComLine && boLine)
      assert.equal(
        String(tiktokComLine).split(',').pop(),
        String(boLine).split(',').pop(),
        'TikTok ttStack: tiktok.com and byteoversea.com must share the same policy',
      )

      const googleLine = rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,google.com,'),
      )
      const appleLine = rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,apple.com,'),
      )
      const icloudLine = rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,icloud.com,'),
      )
      assert.ok(googleLine && appleLine && icloudLine)
      assert.equal(String(googleLine).split(',').pop(), String(appleLine).split(',').pop())
      assert.equal(String(googleLine).split(',').pop(), String(icloudLine).split(',').pop())
      assert.ok(rules.indexOf(icloudLine) < chromeIdx)

      const usLeaf = String(googleLine).split(',').pop()
      assert.equal(
        String(tiktokComLine).split(',').pop(),
        usLeaf,
        'US closed loop: tiktok.com must use same policy as google.com (usExitPol)',
      )

      const disneyLine = rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,disneyplus.com,'),
      )
      const ttusLine = rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,tiktokv.us,'),
      )
      assert.ok(disneyLine && ttusLine)
      assert.equal(
        String(disneyLine).split(',').pop(),
        usLeaf,
        'Disney+ must share usExitPol with google.com',
      )
      assert.equal(
        String(ttusLine).split(',').pop(),
        usLeaf,
        'tiktokv.us must share usExitPol with google.com',
      )

      const msolIdx = rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN,login.microsoftonline.com,'),
      )
      assert.ok(msolIdx >= 0 && msolIdx < chromeIdx)

      const actLine = rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN,activity.windows.com,'),
      )
      assert.ok(actLine, 'expected DOMAIN,activity.windows.com rule')
      assert.equal(
        String(actLine).split(',').pop(),
        usLeaf,
        'activity.windows.com must use msAuthStack like login.live.com',
      )
      const actWinIdx = rules.indexOf(actLine)
      assert.ok(
        actWinIdx >= 0 && actWinIdx < chromeIdx,
        'activity.windows.com must precede PROCESS-NAME,chrome.exe',
      )

      const liveLine = rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN,login.live.com,'),
      )
      assert.ok(liveLine, 'expected DOMAIN,login.live.com rule')
      assert.equal(
        String(liveLine).split(',').pop(),
        usLeaf,
        'US closed loop: msAuthStack must match gaStack / ttStack (usExitPol)',
      )
      assert.ok(
        !String(liveLine).endsWith(',DIRECT'),
        'login.live.com should use usExitPol, not DIRECT',
      )
      const liveIdx = rules.indexOf(liveLine)
      assert.ok(liveIdx >= 0 && chromeIdx >= 0 && liveIdx < chromeIdx)

      const dns = out.dns
      assert.ok(dns && Array.isArray(dns.nameserver))
      assert.equal(
        String(dns.nameserver[0]),
        '223.5.5.5',
        'Chinese-template: keep domestic nameserver first (no unreachable foreign DoH prepend)',
      )
      const nsp = dns['nameserver-policy']
      assert.ok(nsp && typeof nsp === 'object' && !Array.isArray(nsp))
      assert.ok(
        nsp['+.activity.windows.com'] == null,
        'activity.windows.com proxied: script must not force system DNS',
      )

      assert.ok(Array.isArray(dns.fallback) && dns.fallback.length >= 1)
      assert.ok(
        dns.fallback.some((r) => String(r) === '223.5.5.5' || String(r) === '119.29.29.29'),
        'dns.fallback should include local reachable DNS defaults',
      )
      assert.ok(
        Array.isArray(dns['fake-ip-filter']) &&
          dns['fake-ip-filter'].some((x) => String(x) === '+.cursor.sh'),
        'Cursor DIRECT: fake-ip-filter should include +.cursor.sh',
      )
      assert.ok(
        Array.isArray(nsp['+.cursor.sh']) &&
          nsp['+.cursor.sh'].some((x) => String(x) === '223.5.5.5'),
        'Cursor DIRECT: nameserver-policy should resolve cursor.sh via domestic DNS',
      )
      assert.ok(
        nsp['+.google.com'] == null,
        'Google/YouTube must not use domestic nameserver-policy (avoids DNS pollution to wrong IPs)',
      )
      const ipv6MsftReject = out.rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN,ipv6.msftconnecttest.com,REJECT'),
      )
      assert.ok(ipv6MsftReject, 'ipv6.msftconnecttest.com should REJECT when kernel IPv6 is off')
    })

    test(`${path.basename(
      scriptPath,
    )}: dns.fallback defaults append after subscription fallback entries`, () => {
      const main = loadMainFromScriptFile(scriptPath)
      const cfg = cloneConfig(loadFixtureConfig())
      cfg.dns.fallback = ['https://dns.google/dns-query#skip-cert-verify=true']
      const out = main(cfg, 'integration')
      assert.equal(
        String(out.dns.fallback[0]),
        'https://dns.google/dns-query#skip-cert-verify=true',
      )
      assert.ok(out.dns.fallback.some((x) => String(x) === '223.5.5.5'))
    })

    test(`${path.basename(
      scriptPath,
    )}: strips tls/https and bare IPs for 1.1.1.1 / 8.8.8.8 / 8.8.4.4 / 1.0.0.1 from dns lists`, () => {
      const main = loadMainFromScriptFile(scriptPath)
      const cfg = cloneConfig(loadFixtureConfig())
      cfg.dns.nameserver = [
        '223.5.5.5',
        'tls://1.1.1.1',
        'tls://8.8.8.8',
        'https://1.0.0.1/dns-query',
      ]
      cfg.dns.fallback = ['tls://8.8.8.8', '8.8.4.4']
      cfg.dns['default-nameserver'] = ['system', '8.8.8.8', '1.1.1.1']
      cfg.dns['proxy-server-nameserver'] = ['tls://1.1.1.1#skip-cert-verify=true']
      const out = main(cfg, 'integration')
      const joined = [
        ...(out.dns.nameserver || []),
        ...(out.dns.fallback || []),
        ...(out.dns['default-nameserver'] || []),
        ...(out.dns['proxy-server-nameserver'] || []),
      ]
        .map((x) => String(x))
        .join('\n')
      assert.ok(!/\b1\.1\.1\.1\b/.test(joined))
      assert.ok(!/\b8\.8\.8\.8\b/.test(joined))
      assert.ok(!/\b8\.8\.4\.4\b/.test(joined))
      assert.ok(!/\b1\.0\.0\.1\b/.test(joined))
      assert.ok(out.dns.nameserver.some((x) => String(x) === '223.5.5.5'))
      assert.ok(
        Array.isArray(out.dns['proxy-server-nameserver']) &&
          out.dns['proxy-server-nameserver'].every((x) => !/1\.1\.1\.1|8\.8\.8\.8/.test(String(x))),
      )
    })

    test(`${path.basename(
      scriptPath,
    )}: strips 官网 placeholder (114 server or name-domain server) from proxies and all groups`, () => {
      const main = loadMainFromScriptFile(scriptPath)
      const cfg = cloneConfig(loadFixtureConfig())
      const bad114 = '官网: go.dgivn.click'
      const badDomain = '官网: stale.rewrite.example'
      cfg.proxies.push(
        {
          name: bad114,
          type: 'vmess',
          server: '114.114.114.114',
          port: 2235,
          uuid: '556e6dd4-2874-452b-9301-5bafecba35bb',
          alterId: 0,
          cipher: 'auto',
        },
        {
          name: badDomain,
          type: 'vmess',
          server: 'stale.rewrite.example',
          port: 2235,
          uuid: '656e6dd4-2874-452b-9301-5bafecba35bb',
          alterId: 0,
          cipher: 'auto',
        },
      )
      const gca = cfg['proxy-groups'].find((x) => x && x.name === 'CURSOR_FIX_AUTO')
      assert.ok(gca && Array.isArray(gca.proxies))
      gca.proxies.unshift(bad114, badDomain)
      const lb = cfg['proxy-groups'].find((x) => x && x.name === '♻️自动选择')
      assert.ok(lb && Array.isArray(lb.proxies))
      lb.proxies.push(bad114, badDomain)
      const out = main(cfg, 'integration')
      for (const badName of [bad114, badDomain]) {
        assert.ok(!(out.proxies || []).some((x) => x && String(x.name) === badName))
        const groups = out['proxy-groups']
        assert.ok(Array.isArray(groups))
        for (const g of groups) {
          if (!g || !Array.isArray(g.proxies)) continue
          assert.ok(
            !g.proxies.some((n) => String(n) === badName),
            `group ${g.name} should not reference ${badName}`,
          )
        }
      }
    })

    test(`${path.basename(
      scriptPath,
    )}: CURSOR_FIX_AUTO appends 自动选择 / 故障转移 as ultimate fallback`, () => {
      const main = loadMainFromScriptFile(scriptPath)
      const out = main(cloneConfig(loadFixtureConfig()), 'integration')
      const gca = (out['proxy-groups'] || []).find((x) => x && x.name === 'CURSOR_FIX_AUTO')
      assert.ok(gca && Array.isArray(gca.proxies) && gca.proxies.length > 0)
      const joined = gca.proxies.map(String).join('\n')
      assert.match(joined, /自动选择/)
    })

    test(`${path.basename(
      scriptPath,
    )}: CURSOR_AUTO strips AnyTLS and Tuic; url-test/fallback use gstatic probe`, () => {
      const main = loadMainFromScriptFile(scriptPath)
      const out = main(cloneConfig(loadFixtureConfig()), 'integration')
      const groups = out['proxy-groups']
      assert.ok(Array.isArray(groups))
      assertCursorAutoStreamSafeWhenPresent(groups)
      assertCursorStreamNoDirectWhenPresent(groups)
      const cur = groups.find((g) => g && g.name === 'CURSOR_AUTO')
      assert.ok(cur && Array.isArray(cur.proxies))
      assertCloudflareProbeReplaced(groups)
      assertNoMieruOrMixedRelayProxies(out)
      assertNoMixedRelayInHealthCheckGroups(groups)
      assertMixedRelayStrippedFromSelectGroups(groups)
      assert.equal(out['unified-delay'], false)
      assertChinaSafeDns(out)
    })

    test(`${path.basename(
      scriptPath,
    )}: spotify routes to dev cursor policy (not raw 故障转移 name in rule)`, () => {
      const main = loadMainFromScriptFile(scriptPath)
      const out = main(cloneConfig(loadFixtureConfig()), 'integration')
      const line = findRuleLine(
        out.rules,
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,spotify.com,'),
      )
      assert.match(
        line,
        /CURSOR_FIX_AUTO|CURSOR_AUTO|CURSOR_FIX|🇺🇸29美国旧金山-全网优化\(AnyTLS\)|♻️自动选择/,
      )
      assert.ok(!line.endsWith(',🔯故障转移'), 'spotify should not bind to failover group alone')
    })

    test(`${path.basename(
      scriptPath,
    )}: github.com prepends to cursor dev policy (not ♻️自动选择)`, () => {
      const main = loadMainFromScriptFile(scriptPath)
      const out = main(cloneConfig(loadFixtureConfig()), 'integration')
      const gh = out.rules.find((r) => /^DOMAIN-SUFFIX,github\.com,/i.test(String(r)))
      assert.ok(gh, 'expected github.com rule')
      assert.match(String(gh), /CURSOR_FIX_AUTO|CURSOR_AUTO|CURSOR_FIX/)
      assert.ok(!String(gh).includes('♻️自动选择'))
    })

    if (scriptPath === SCRIPT_GLOBAL) {
      test(`${path.basename(scriptPath)}: registry.npmjs.org prepends to cursor dev policy (not ♻️自动选择)`, () => {
        const main = loadMainFromScriptFile(scriptPath)
        const out = main(cloneConfig(loadFixtureConfig()), 'integration')
        const npm = out.rules.find((r) => String(r).includes('registry.npmjs.org'))
        assert.ok(npm, 'expected registry.npmjs.org rule')
        assert.match(String(npm), /CURSOR_FIX_AUTO|CURSOR_AUTO|CURSOR_FIX/)
        assert.ok(!String(npm).includes('♻️自动选择'))
      })
    }
  }
})

describe('AppData-shaped subscription (sanitized fixture + real main)', () => {
  test('fixture exists (regenerate: yarn sanitizer:clash-verge-yaml)', () => {
    assert.ok(fs.existsSync(FIXTURE_APPDATA_SANITIZED), `missing ${FIXTURE_APPDATA_SANITIZED}`)
  })

  function loadAppdataFixture() {
    const text = fs.readFileSync(FIXTURE_APPDATA_SANITIZED, 'utf8')
    return yaml.load(text)
  }

  for (const scriptPath of [SCRIPT_SWMQ, SCRIPT_GLOBAL]) {
    test(`${path.basename(
      scriptPath,
    )}: R535 fixture — full rule prepend + probe rewrite on real merge shape`, () => {
      const main = loadMainFromScriptFile(scriptPath)
      const out = main(cloneConfig(loadAppdataFixture()), 'appdata-fixture')
      assert.ok(Array.isArray(out.rules))
      assert.ok(out.rules.length > 200, 'expected subscription-scale rules list')
      assert.ok(
        typeof out.rules[0] === 'string' &&
          out.rules[0].startsWith('IP-CIDR,169.254.169.254/32,REJECT'),
        'IMDS REJECT must precede subscription rules',
      )

      const apiIdx = out.rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN,api.bilibili.com,'),
      )
      const directIdx = out.rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,bilibili.com,DIRECT'),
      )
      assert.ok(apiIdx >= 0 && directIdx >= 0 && apiIdx < directIdx)

      const ytIdx = out.rules.findIndex(
        (r) => typeof r === 'string' && r.includes('youtubei.googleapis.com'),
      )
      const googleIdx = out.rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,google.com,'),
      )
      assert.ok(ytIdx >= 0 && googleIdx >= 0 && ytIdx < googleIdx)

      const tvIdx = out.rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,tiktokv.com,'),
      )
      const ttwsIdx = out.rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,ttwstatic.com,'),
      )
      const chromeIdx = out.rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('PROCESS-NAME,chrome.exe,'),
      )
      assert.ok(tvIdx >= 0 && chromeIdx >= 0 && tvIdx < chromeIdx)
      assert.ok(ttwsIdx >= 0 && ttwsIdx < chromeIdx)

      const boIdx = out.rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,byteoversea.com,'),
      )
      assert.ok(boIdx >= 0 && boIdx < chromeIdx)

      const tiktokComLine = out.rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,tiktok.com,'),
      )
      const boLine = out.rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,byteoversea.com,'),
      )
      assert.ok(tiktokComLine && boLine)
      assert.equal(String(tiktokComLine).split(',').pop(), String(boLine).split(',').pop())

      const googleLine = out.rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,google.com,'),
      )
      const icloudLine = out.rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,icloud.com,'),
      )
      assert.ok(googleLine && icloudLine)
      assert.equal(String(googleLine).split(',').pop(), String(icloudLine).split(',').pop())

      const usLeafR = String(googleLine).split(',').pop()
      assert.equal(
        String(tiktokComLine).split(',').pop(),
        usLeafR,
        'US closed loop: tiktok vs google',
      )

      const disneyLineR = out.rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,disneyplus.com,'),
      )
      const ttusLineR = out.rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,tiktokv.us,'),
      )
      assert.ok(disneyLineR && ttusLineR)
      assert.equal(String(disneyLineR).split(',').pop(), usLeafR)
      assert.equal(String(ttusLineR).split(',').pop(), usLeafR)

      const msolIdxR = out.rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN,login.microsoftonline.com,'),
      )
      assert.ok(msolIdxR >= 0 && msolIdxR < chromeIdx)

      const actLineR = out.rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN,activity.windows.com,'),
      )
      assert.ok(actLineR)
      assert.equal(String(actLineR).split(',').pop(), usLeafR)
      const actWinIdxR = out.rules.indexOf(actLineR)
      assert.ok(actWinIdxR >= 0 && actWinIdxR < chromeIdx)

      const liveLine = out.rules.find(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN,login.live.com,'),
      )
      assert.ok(liveLine)
      assert.equal(String(liveLine).split(',').pop(), usLeafR)
      assert.ok(!String(liveLine).endsWith(',DIRECT'))
      const liveIdx = out.rules.indexOf(liveLine)
      assert.ok(liveIdx >= 0 && liveIdx < chromeIdx)

      const groups = out['proxy-groups']
      assert.ok(Array.isArray(groups))
      assertCloudflareProbeReplaced(groups)
      assertNoCloudflareGenerate204Probes(groups)
      assertCursorAutoStreamSafeWhenPresent(groups)
      assertCursorStreamNoDirectWhenPresent(groups)
      assertNoMieruOrMixedRelayProxies(out)
      assertNoMixedRelayInHealthCheckGroups(groups)
      assertMixedRelayStrippedFromSelectGroups(groups)
      assert.equal(out['unified-delay'], false)
      assertChinaSafeDns(out)

      const anvilRule = out.rules.find(
        (r) => typeof r === 'string' && r.startsWith('PROCESS-NAME,anvil.exe,'),
      )
      assert.ok(anvilRule, 'anvil.exe process rule must exist')
      assert.ok(
        !String(anvilRule).endsWith(',DIRECT'),
        'anvil fork RPC must use DEV_PROXY (DIRECT TLS timeout on CN networks)',
      )
      assert.ok(String(anvilRule).endsWith(',DEV_PROXY'), 'anvil.exe should route via DEV_PROXY')
      const anvilIdx = out.rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('PROCESS-NAME,anvil.exe,'),
      )
      const infuraIdx = out.rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,infura.io,'),
      )
      const infuraRule = infuraIdx >= 0 ? out.rules[infuraIdx] : ''
      const nodeProcIdxEarly = out.rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('PROCESS-NAME,node.exe,'),
      )
      const uniswapIdx = out.rules.findIndex(
        (r) => typeof r === 'string' && r.startsWith('DOMAIN-SUFFIX,gateway.uniswap.org,'),
      )
      assert.ok(anvilIdx >= 0 && infuraIdx >= 0, 'anvil and infura rules must exist')
      assert.ok(
        String(infuraRule).endsWith(',DEV_PROXY'),
        'infura.io fork RPC must use DEV_PROXY (not CURSOR_AUTO[DIRECT])',
      )
      assert.ok(
        infuraIdx < anvilIdx,
        'infura.io domain rule should precede anvil.exe process rule (domain match first)',
      )
      assert.ok(uniswapIdx >= 0, 'gateway.uniswap.org dev rule must exist')
      assert.ok(
        nodeProcIdxEarly >= 0 && uniswapIdx < nodeProcIdxEarly,
        'Uniswap domain rules must precede PROCESS-NAME,node.exe',
      )
      const devGroup = (out['proxy-groups'] || []).find((g) => g && g.name === 'DEV_PROXY')
      assert.ok(devGroup, 'DEV_PROXY proxy group must exist for yarn dev')
      assert.ok(
        !devGroup.proxies.includes('DIRECT'),
        'DEV_PROXY must not include DIRECT (CN TLS timeout)',
      )

      const dnsR = out.dns
      assert.ok(dnsR && Array.isArray(dnsR.nameserver))
      assert.equal(
        String(dnsR.nameserver[0]),
        'https://223.5.5.5/dns-query#skip-cert-verify=true',
        'R535: domestic-first nameserver order preserved (no foreign DoH prepend on CN networks)',
      )
      const nspR = dnsR['nameserver-policy']
      assert.ok(nspR && typeof nspR === 'object')
      assert.ok(
        nspR['+.activity.windows.com'] == null,
        'R535: activity.windows.com must not get forced system DNS from script',
      )

      const fbR = dnsR.fallback
      assert.ok(
        Array.isArray(fbR) && fbR.length >= 2,
        'R535 had no dns.fallback; script should append defaults',
      )
      assert.ok(fbR.some((x) => String(x) === '223.5.5.5'))
      const ffR = dnsR['fallback-filter']
      assert.ok(ffR && typeof ffR === 'object')
      assert.ok(
        !Array.isArray(ffR.domain),
        'fallback-filter.domain removed to avoid polluted google/youtube fallback path',
      )
      assert.equal(ffR.geoip, true)
    })
  }

  test('optional: live %AppData% R535 yaml (unsanitized) parses and main() runs without throw', (t) => {
    const live = defaultAppDataSubscriptionPath()
    if (!fs.existsSync(live)) {
      t.skip(`no live file: ${live}`)
      return
    }
    const main = loadMainFromScriptFile(SCRIPT_SWMQ)
    const doc = yaml.load(fs.readFileSync(live, 'utf8'))
    const out = main(cloneConfig(doc), 'live-appdata')
    assert.ok(Array.isArray(out.rules) && out.rules.length > 200)
    assertCloudflareProbeReplaced(out['proxy-groups'])
    assertNoMieruOrMixedRelayProxies(out)
    assertNoMixedRelayInHealthCheckGroups(out['proxy-groups'])
  })
})

describe('Merge.yaml canonical template', () => {
  test('passes clash-merge smoke structure checks', () => {
    const text = fs.readFileSync(MERGE_YAML, 'utf8')
    const errs = mergeYamlChecks(text)
    assert.deepEqual(errs, [])
  })
})

describe('sync-to-verge.cjs (node + temp dest)', () => {
  test('copies profile scripts and Merge.yaml when --dest is set', () => {
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'verge-sync-node-'))
    try {
      const r = spawnSync(process.execPath, [SYNC_CJS, `--dest=${dest}`], { encoding: 'utf8' })
      assert.equal(r.status, 0, r.stderr || r.stdout)
      const a = fs.readFileSync(path.join(dest, 'swmqCVqEyh6Z.js'))
      const b = fs.readFileSync(path.join(DIR, 'profiles', 'swmqCVqEyh6Z.js'))
      assert.deepEqual(a, b)
      const c = fs.readFileSync(path.join(dest, 'Script.js'))
      const d = fs.readFileSync(path.join(DIR, 'profiles', 'Script.js'))
      assert.deepEqual(c, d)
      const e = fs.readFileSync(path.join(dest, 'Merge.yaml'))
      const f = fs.readFileSync(MERGE_YAML)
      assert.deepEqual(e, f)
    } finally {
      fs.rmSync(dest, { recursive: true, force: true })
    }
  })
})

describe('sync-to-verge.ps1 (real PowerShell + temp dest)', () => {
  test(
    'copies profile scripts and Merge.yaml to -Dest when provided',
    { skip: process.platform !== 'win32' },
    () => {
      const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'verge-sync-test-'))
      try {
        const r = spawnSync(
          'powershell.exe',
          ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SYNC_PS1, '-Dest', dest],
          { encoding: 'utf8' },
        )
        assert.equal(r.status, 0, r.stderr || r.stdout)
        const a = fs.readFileSync(path.join(dest, 'swmqCVqEyh6Z.js'))
        const b = fs.readFileSync(path.join(DIR, 'profiles', 'swmqCVqEyh6Z.js'))
        assert.deepEqual(a, b)
        const c = fs.readFileSync(path.join(dest, 'Script.js'))
        const d = fs.readFileSync(path.join(DIR, 'profiles', 'Script.js'))
        assert.deepEqual(c, d)
        const e = fs.readFileSync(path.join(dest, 'Merge.yaml'))
        const f = fs.readFileSync(MERGE_YAML)
        assert.deepEqual(e, f)
      } finally {
        fs.rmSync(dest, { recursive: true, force: true })
      }
    },
  )
})
