// 订阅 Script：在 Verge 合并后的最终 config 上前置 rules；策略自动绑定订阅里的分组，不死盯手动节点
// 解锁：UNLOCK_* 可用时优先；usExitPol 有「自动选择」时优先池否则 pickUsLeaf（与 Script.js 同）；p 通用/Cursor/npm；api.bilibili.com→twPol；wcPol WalletConnect 等。
// 时区：align-windows-timezone.ps1；以 IP 为准闭环时可不改 OS 时区。
// DNS：剔除订阅里 tls/https 到 1.1.1.1/8.8.8.8 的字面端点（避免 DoT :853 走 MATCH→代理）；补 223/119 fallback；与 Script.js 同。
// 同步：`yarn sync:clash-verge-rev` → Verge `profiles`；刷新订阅。日志 bind 9097/7897/53 占用：**托盘退出 Verge** 后 `yarn stop:verge-mihomo-orphans` 再开。Chat/Agent 代理缓冲：**先退出 Verge** 再 `yarn patch:verge-cursor-bypass`，开 Verge 后开关系统代理并重启 Cursor。
// 169.254.169.254 Azure IMDS：本机不可达时 prepend 首条 REJECT（与 Script.js 同）；Azure VM 需 IMDS 时删此行。
// Verge「YouTube Premium」解锁格测的是 /premium 页面解析，易误报「测试失败」；路由已走 ytPol 时仍红多为检测/Cookie 页问题，以浏览器实际为准（clash-verge-rev#6204）。

/** Mihomo 脚本里 proxy-groups 通常为数组；若被序列化成对象则转为数组再匹配 */
function allProxyGroups(config) {
  var raw = config && config['proxy-groups']
  if (Array.isArray(raw)) return raw
  if (raw && typeof raw === 'object') {
    var out = []
    var k, g
    for (k in raw) {
      if (!Object.prototype.hasOwnProperty.call(raw, k)) continue
      g = raw[k]
      if (!g || typeof g !== 'object') continue
      if (!g.name) out.push(Object.assign({}, g, { name: k }))
      else out.push(g)
    }
    return out
  }
  return []
}

function groupByName(list, name) {
  var i
  for (i = 0; i < list.length; i++) {
    if (list[i] && list[i].name === name) return list[i]
  }
  return null
}

/** Verge 合并时可能把 UNLOCK_* 的 proxies 清空为 []，仍占位会导致规则指到空组 → 日志 doesn't match any rule / dial DIRECT */
function groupUsable(list, name) {
  var g = groupByName(list, name)
  if (!g || !Array.isArray(g.proxies) || g.proxies.length === 0) return null
  return g
}

/** 订阅里组名常带 emoji/变体选择符，与 JS 字面量「♻️自动选择」逐字比较会失败 → 用正则匹配并返回 YAML 里的真实 name */
function firstGroupNameMatching(list, re) {
  if (!Array.isArray(list)) return null
  var i, g, nm, pl
  for (i = 0; i < list.length; i++) {
    g = list[i]
    if (!g) continue
    nm = g.name != null ? String(g.name) : ''
    if (!nm || !re.test(nm)) continue
    pl = g.proxies
    if (!Array.isArray(pl) || pl.length === 0) continue
    return nm
  }
  return null
}

/** 机场主 url-test 池（候选节点最多），作 tw/yt 最后兜底；排除 CURSOR/ChatGPT 等小池 */
function pickLargestUrlTestPolicy(config) {
  var list = allProxyGroups(config)
  var best = null
  var bestLen = 0
  var i, g, pl, nm
  for (i = 0; i < list.length; i++) {
    g = list[i]
    if (!g || g.type !== 'url-test') continue
    nm = g.name != null ? String(g.name) : ''
    if (!nm || /CURSOR_AUTO|ChatGPT|GPT|OpenAI|DELAY|延迟条|测速条/i.test(nm)) continue
    pl = g.proxies
    if (!Array.isArray(pl) || !pl.length) continue
    if (pl.length > bestLen) {
      bestLen = pl.length
      best = nm
    }
  }
  return best
}

/** 港澳台站点要稳定台出口；♻️自动选择按全球延迟常选美/日。若订阅含 4/5 台湾叶子节点，规则可直接写出站名（不必进 url-test 池）。 */
function pickTaiwanLeafProxy(config) {
  var proxies = config && config.proxies
  if (!Array.isArray(proxies)) return null
  var prefer = ['5台湾-联通/移动(AnyTLS)', '4台湾-联通优化(AnyTLS)']
  var i, j, p
  for (j = 0; j < prefer.length; j++) {
    for (i = 0; i < proxies.length; i++) {
      p = proxies[i]
      if (p && p.name === prefer[j]) return prefer[j]
    }
  }
  for (i = 0; i < proxies.length; i++) {
    p = proxies[i]
    if (!p || p.name == null) continue
    if (/^[45]台湾-/.test(String(p.name))) return String(p.name)
  }
  return null
}

/** YouTube Premium 探针：稳定美国 AnyTLS 叶子；须把 youtubei 写在 DOMAIN-SUFFIX,googleapis.com 之前。 */
function pickUsLeafProxy(config) {
  var proxies = config && config.proxies
  if (!Array.isArray(proxies)) return null
  /** 29 易超时；无「自动选择」回退时才用此列表 */
  var prefer = [
    '🇺🇸12美国旧金山-全网优化(AnyTLS)',
    '🇺🇸11美国西集群-全网优化(AnyTLS)',
    '🇺🇸39美国华盛顿-全网优化(AnyTLS)',
    '44美国维加斯-全网优化(AnyTLS)',
    '🇺🇸29美国旧金山-全网优化(AnyTLS)',
  ]
  var i, j, p
  for (j = 0; j < prefer.length; j++) {
    for (i = 0; i < proxies.length; i++) {
      p = proxies[i]
      if (p && p.name === prefer[j]) return prefer[j]
    }
  }
  for (i = 0; i < proxies.length; i++) {
    p = proxies[i]
    if (!p || p.name == null) continue
    var s = String(p.name)
    if (/🇺🇸[^\n]*美国[^\n]*AnyTLS/.test(s)) return s
    if (/^\d+美国[^\n]*AnyTLS/.test(s)) return s
  }
  return null
}

/** 巴哈姆特 / 哔哩港澳台：UNLOCK_TW_HK → 台湾叶子（若有）→ 自动选择池 → 故障转移 → 主入口组名（模糊） */
function pickTwHkPolicy(config, fallbackP) {
  var list = allProxyGroups(config)
  if (!list.length) return fallbackP
  var g = groupUsable(list, 'UNLOCK_TW_HK')
  if (g) return g.name
  var twLeaf = pickTaiwanLeafProxy(config)
  if (twLeaf) return twLeaf
  var nm = firstGroupNameMatching(list, /自动选择/)
  if (nm) return nm
  nm = firstGroupNameMatching(list, /故障转移/)
  if (nm) return nm
  nm = firstGroupNameMatching(list, /狗狗加速/)
  if (nm) return nm
  nm = pickLargestUrlTestPolicy(config)
  if (nm) return nm
  return fallbackP
}

/** YouTube / Premium：UNLOCK_YTPremium → 自动选择 → 故障转移 → 主入口（模糊） */
function pickYtPremiumPolicy(config, fallbackP) {
  var list = allProxyGroups(config)
  if (!list.length) return fallbackP
  var g = groupUsable(list, 'UNLOCK_YTPremium')
  if (g) return g.name
  var nm = firstGroupNameMatching(list, /自动选择/)
  if (nm) return nm
  nm = firstGroupNameMatching(list, /故障转移/)
  if (nm) return nm
  nm = firstGroupNameMatching(list, /狗狗加速/)
  if (nm) return nm
  nm = pickLargestUrlTestPolicy(config)
  if (nm) return nm
  return fallbackP
}

function pickAutoPolicy(config) {
  var list = allProxyGroups(config)
  var g
  var i

  g = groupByName(list, '♻️自动选择')
  if (g) return g.name
  var fuzzyLb = firstGroupNameMatching(list, /自动选择/)
  if (fuzzyLb) return fuzzyLb

  g = groupByName(list, '🔯故障转移')
  if (g) return g.name
  var fuzzyFb = firstGroupNameMatching(list, /故障转移/)
  if (fuzzyFb) return fuzzyFb

  for (i = 0; i < list.length; i++) {
    g = list[i]
    if (g && g.type === 'fallback' && g.name && /故障|fail|备用|转移/i.test(g.name)) return g.name
  }

  var anyUrlTest = null
  for (i = 0; i < list.length; i++) {
    g = list[i]
    if (!g || g.type !== 'url-test' || !g.name) continue
    if (/ChatGPT|GPT|OpenAI/i.test(g.name)) continue
    if (/自动|Auto|latency|延迟|测速|url-test|LB|负载/i.test(g.name)) return g.name
    if (!anyUrlTest) anyUrlTest = g.name
  }
  if (anyUrlTest) return anyUrlTest

  g = groupByName(list, '狗狗加速.com')
  if (g) return g.name
  var fuzzyDog = firstGroupNameMatching(list, /狗狗加速/)
  if (fuzzyDog) return fuzzyDog

  g = groupByName(list, 'CURSOR_AUTO')
  if (g) return g.name

  return 'GLOBAL'
}

/** 订阅「官网」等占位 vmess 常误写 server 为 114 DNS，日志表现为 dial 114.114.114.114:2235 全超时。 */
function proxyServerIsDnsIpMasquerade(px) {
  if (!px || px.server == null) return false
  var h = String(px.server).trim()
  return /^114\.114\.11[45]\.11[45]$/.test(h)
}

function proxyByNameMap(config) {
  var map = {}
  var i, px
  if (!config || !Array.isArray(config.proxies)) return map
  for (i = 0; i < config.proxies.length; i++) {
    px = config.proxies[i]
    if (px && px.name != null) map[String(px.name)] = px
  }
  return map
}

function filterOutDnsMasqueradeProxyNames(config, names) {
  if (!Array.isArray(names)) return []
  var map = proxyByNameMap(config)
  return names.filter(function (nm) {
    var p = map[String(nm)]
    if (!p) return true
    return !proxyServerIsDnsIpMasquerade(p)
  })
}

/**
 * 订阅里「官网: xxx」占位 vmess：常见 server=114 DNS（日志 114:2235）；若曾被改写成与名称同主机名（日志 go.dgivn.click:2235 且 DNS 无 A），一并整段删除并从所有 proxy-groups 摘除。
 */
function officialPlaceholderShouldStrip(px) {
  if (!px || px.name == null) return false
  if (!/官网\s*:/.test(String(px.name))) return false
  if (proxyServerIsDnsIpMasquerade(px)) return true
  if (px.server == null) return false
  var m = String(px.name).match(/官网\s*:\s*([A-Za-z0-9.-]+\.[A-Za-z]{2,})/)
  if (!m || !m[1]) return false
  return String(px.server).trim().toLowerCase() === m[1].toLowerCase()
}

function stripBrokenDnsOfficialPlaceholders(config) {
  if (!config || !Array.isArray(config.proxies)) return
  var toRemove = {}
  var i, px
  for (i = 0; i < config.proxies.length; i++) {
    px = config.proxies[i]
    if (!px || px.name == null) continue
    if (officialPlaceholderShouldStrip(px)) {
      toRemove[String(px.name)] = 1
    }
  }
  if (Object.keys(toRemove).length === 0) return
  config.proxies = config.proxies.filter(function (p) {
    return !p || p.name == null || !toRemove[String(p.name)]
  })
  var raw = config['proxy-groups']
  if (!raw) return
  function stripGroup(g) {
    if (!g || !Array.isArray(g.proxies)) return
    g.proxies = g.proxies.filter(function (nm) {
      return !toRemove[String(nm)]
    })
  }
  if (Array.isArray(raw)) {
    for (i = 0; i < raw.length; i++) stripGroup(raw[i])
  } else if (typeof raw === 'object') {
    var k
    for (k in raw) {
      if (!Object.prototype.hasOwnProperty.call(raw, k)) continue
      stripGroup(raw[k])
    }
  }
}

/** 按 Mihomo proxy.type：流式优先 hysteria2/vmess 等；排除 tuic、mieru（易 socks 超时）、默认不收 anytls（作末级兜底）。 */
function proxyLeafOkForCursorStream(px) {
  if (!px || px.name == null) return false
  if (proxyServerIsDnsIpMasquerade(px)) return false
  var t = String(px.type || '').toLowerCase()
  if (t === 'anytls' || t === 'tuic' || t === 'mieru') return false
  if (/anytls|tuic/i.test(String(px.name))) return false
  var ok = { hysteria2: 1, vmess: 1, vless: 1, ss: 1, shadowsocks: 1, trojan: 1, snell: 1 }
  return !!ok[t]
}

function isLikelyMixedRelayName(name) {
  return /[（(]\s*M\s*[）)]/i.test(String(name))
}

/**
 * 优先 hysteria2 → 其它白名单 type；无则再收 anytls（仍排除 tuic/mieru）；名称带（M）的在有其它候选时跳过。
 */
function pickCursorStreamingLeaves(config) {
  var proxies = config && config.proxies
  if (!Array.isArray(proxies)) return []

  function collect(excludeMixedName, allowAnytls) {
    var hy2 = []
    var good = []
    var at = []
    var i, px, nm, t
    for (i = 0; i < proxies.length; i++) {
      px = proxies[i]
      if (!px || px.name == null) continue
      nm = String(px.name)
      t = String(px.type || '').toLowerCase()
      if (t === 'tuic' || t === 'mieru') continue
      if (/tuic/i.test(nm)) continue

      if (allowAnytls && (t === 'anytls' || /anytls/i.test(nm))) {
        if (proxyServerIsDnsIpMasquerade(px)) continue
        at.push(nm)
        continue
      }
      if (!allowAnytls && (t === 'anytls' || /anytls/i.test(nm))) continue

      if (!proxyLeafOkForCursorStream(px)) continue
      if (excludeMixedName && isLikelyMixedRelayName(nm)) continue
      if (t === 'hysteria2') hy2.push(nm)
      else good.push(nm)
    }
    return { hy2: hy2, good: good, anytls: at }
  }

  var a = collect(true, false)
  var out = a.hy2.concat(a.good)
  if (out.length === 0) {
    var b = collect(false, false)
    out = b.hy2.concat(b.good)
  }
  if (out.length === 0) {
    var c = collect(false, true)
    out = c.anytls
  }
  if (out.length > 24) out = out.slice(0, 24)
  return out
}

/** 兜底：按名称排除 AnyTLS/Tuic，并按 type 排除 mieru。 */
function pickStreamSafeProxyLeaves(config) {
  var a = pickCursorStreamingLeaves(config)
  if (a.length) return a
  var proxies = config && config.proxies
  if (!Array.isArray(proxies)) return []
  var out = []
  var i, px, t
  for (i = 0; i < proxies.length; i++) {
    px = proxies[i]
    if (!px || px.name == null) continue
    if (proxyServerIsDnsIpMasquerade(px)) continue
    t = String(px.type || '').toLowerCase()
    if (t === 'mieru' || t === 'tuic') continue
    var s = String(px.name)
    if (/anytls|tuic/i.test(s)) continue
    out.push(s)
    if (out.length >= 16) break
  }
  return out
}

/**
 * 规则硬编码 CURSOR_FIX 时必须存在对应 proxy-group；否则内核校验失败，Verge 退回最小配置（规则页空白）。
 */
function ensureCursorFixProxyGroups(config) {
  if (!config) return
  if (!Array.isArray(config['proxy-groups'])) config['proxy-groups'] = []
  var groups = config['proxy-groups']
  var list = allProxyGroups(config)
  if (groupByName(list, 'CURSOR_FIX') && groupByName(list, 'CURSOR_FIX_AUTO')) return

  var proxies = config.proxies
  var leafPool = []
  var prefer = ['🇸🇬11新加坡-全网优化(Hy2)', '🇯🇵6日本-全网优化(Hy2)', '🇭🇰1香港集群-全网优化(Hy2)']
  var i, j, p, px
  if (Array.isArray(proxies)) {
    leafPool = pickCursorStreamingLeaves(config).slice()
    if (leafPool.length === 0) {
      for (j = 0; j < prefer.length; j++) {
        for (i = 0; i < proxies.length; i++) {
          p = proxies[i]
          if (p && p.name === prefer[j]) {
            leafPool.push(String(p.name))
            break
          }
        }
      }
    }
    if (leafPool.length === 0) {
      var ss = pickStreamSafeProxyLeaves(config)
      if (ss.length) {
        for (i = 0; i < Math.min(8, ss.length); i++) leafPool.push(ss[i])
      } else {
        for (i = 0; i < proxies.length && leafPool.length < 8; i++) {
          px = proxies[i]
          if (px && px.name != null && !proxyServerIsDnsIpMasquerade(px))
            leafPool.push(String(px.name))
        }
      }
    }
  }

  if (!groupByName(list, 'CURSOR_FIX_AUTO') && leafPool.length > 0) {
    groups.push({
      name: 'CURSOR_FIX_AUTO',
      type: 'fallback',
      proxies: leafPool,
      url: 'https://www.gstatic.com/generate_204',
      interval: 45,
      lazy: false,
      timeout: 10000,
    })
  }

  list = allProxyGroups(config)
  if (groupByName(list, 'CURSOR_FIX')) return

  var autoNm = firstGroupNameMatching(list, /自动选择/)
  var fbNm = firstGroupNameMatching(list, /故障转移/)
  var dogNm = firstGroupNameMatching(list, /狗狗加速/)
  var anyTlsG = groupByName(list, 'AnyTLS')
  var anyTlsNm = anyTlsG ? String(anyTlsG.name) : null
  var selProxies = []
  var lockPrefer = [
    '🇸🇬11新加坡-全网优化(Hy2)',
    '🇯🇵6日本-全网优化(Hy2)',
    '🇭🇰1香港集群-全网优化(Hy2)',
  ]
  var proxyNames = {}
  if (Array.isArray(config.proxies)) {
    for (i = 0; i < config.proxies.length; i++) {
      if (config.proxies[i] && config.proxies[i].name != null)
        proxyNames[String(config.proxies[i].name)] = 1
    }
  }
  for (i = 0; i < lockPrefer.length; i++) {
    if (proxyNames[lockPrefer[i]]) selProxies.push(lockPrefer[i])
  }
  if (groupByName(list, 'CURSOR_FIX_AUTO')) selProxies.push('CURSOR_FIX_AUTO')
  if (autoNm) selProxies.push(autoNm)
  if (fbNm) selProxies.push(fbNm)
  if (anyTlsNm) selProxies.push(anyTlsNm)
  if (dogNm) selProxies.push(dogNm)
  if (groupByName(list, 'CURSOR_AUTO')) selProxies.push('CURSOR_AUTO')
  selProxies.push('DIRECT')
  var seen = {}
  var out = []
  for (i = 0; i < selProxies.length; i++) {
    if (seen[selProxies[i]]) continue
    seen[selProxies[i]] = 1
    out.push(selProxies[i])
  }
  groups.push({
    name: 'CURSOR_FIX',
    type: 'select',
    proxies: out,
  })
}

/**
 * 订阅里自带的 CURSOR_FIX_AUTO 常被 url-test 选到 mieru/(M)/AnyTLS 不稳节点；有可用候选时整池替换；并统一为 fallback 顺序切换。
 */
function applyCursorFixAutoAsSequentialFallback(g) {
  if (
    !g ||
    String(g.name) !== 'CURSOR_FIX_AUTO' ||
    !Array.isArray(g.proxies) ||
    g.proxies.length === 0
  )
    return
  g.type = 'fallback'
  g.url = 'https://www.gstatic.com/generate_204'
  g.interval = 45
  g.lazy = false
  if (g.tolerance !== undefined) delete g.tolerance
  if (!g.timeout || g.timeout < 10000) g.timeout = 10000
}

function normalizeCursorFixAutoProxies(config) {
  if (!config) return
  var list = allProxyGroups(config)
  var g = groupByName(list, 'CURSOR_FIX_AUTO')
  if (!g || !Array.isArray(g.proxies) || g.proxies.length === 0) return
  var safe = pickCursorStreamingLeaves(config)
  if (safe.length > 0) g.proxies = safe
  g.proxies = filterOutDnsMasqueradeProxyNames(config, g.proxies)
  if (g.proxies.length === 0) {
    safe = pickCursorStreamingLeaves(config)
    if (safe.length > 0) g.proxies = safe
  }
  if (g.proxies.length === 0) return
  applyCursorFixAutoAsSequentialFallback(g)
}

/** 规则行「类型 + 匹配键」用于识别是否为本脚本注入过的同一行（换策略名时可整块剥掉重注） */
function ruleKey(line) {
  var parts = String(line).split(',')
  if (parts.length < 2) return String(line)
  return parts[0] + ',' + parts[1]
}

function stripOldInjected(rules, prepend) {
  if (!Array.isArray(rules) || !prepend.length) return rules
  var i = 0
  while (i < rules.length && i < prepend.length) {
    if (typeof rules[i] !== 'string') break
    if (ruleKey(rules[i]) !== ruleKey(prepend[i])) break
    i++
  }
  return i > 0 ? rules.slice(i) : rules
}

/** 去掉订阅里把 WC/Reown 指到 GLOBAL 的冲突行（仅处理字符串规则；RULE-SET 等对象项保留） */
function filterWcGlobalRules(rules) {
  if (!Array.isArray(rules)) return []
  return rules.filter(function (line) {
    if (typeof line !== 'string') return true
    var t = line.trim()
    var parts = t.split(',')
    var pol = parts.length ? parts[parts.length - 1].trim().toUpperCase() : ''
    if (pol !== 'GLOBAL') return true
    if (
      /walletconnect|reown|relay\.wallet|verify\.walletconnect|wc-relay|pulse\.walletconnect|registry\.npmjs|npmjs\.org|applicationinsights\.azure\.com/i.test(
        t,
      )
    )
      return false
    return true
  })
}

/** 去掉订阅里把 Google/YouTube 主站族指到 DIRECT 的行；保留 safebrowsing / 国内 google.cn 等 */
function filterGoogleFamilyDirectRules(rules) {
  if (!Array.isArray(rules)) return []
  return rules.filter(function (line) {
    if (typeof line !== 'string') return true
    var t = line.trim()
    var parts = t.split(',')
    if (parts.length < 3) return true
    var pol = parts[parts.length - 1].trim().toUpperCase()
    if (pol !== 'DIRECT') return true
    var head = t.slice(0, t.lastIndexOf(',')).toLowerCase()
    if (/safebrowsing|googleapis\.cn|\.google\.cn[^,]*$|xn--/.test(head)) return true
    if (
      /youtube|youtubekids|googlevideo|ytimg|gstatic|google\.com|googleapis\.com|googleusercontent|ggpht|gvt1|gvt2|withgoogle|chrome\.com|gmail\.com|g\.co\b/.test(
        head,
      )
    )
      return false
    return true
  })
}

/** 含国内公共 DNS 模板时补 dns.fallback */
function dnsListHasChinesePublicDns(arr) {
  if (!Array.isArray(arr)) return false
  return /223\.5\.5\.5|223\.6\.6\.6|alidns|doh\.pub|dot\.pub|114\.114/i.test(arr.join('\n'))
}

var DNS_FALLBACK_DEFAULT_ENTRIES = ['223.5.5.5', '119.29.29.29']

function stripForeignLiteralDnsEndpoints(config) {
  if (!config || !config.dns) return
  var dns = config.dns
  var LOCAL = ['223.5.5.5', '119.29.29.29']
  function isForeign(s) {
    var t = String(s).trim()
    if (!t) return false
    if (/^system$/i.test(t)) return false
    if (/^dhcp:\/\//i.test(t)) return false
    if (/^(1\.1\.1\.1|1\.0\.0\.1|8\.8\.8\.8|8\.8\.4\.4)$/i.test(t)) return true
    return /^(tls|https):\/\/(1\.1\.1\.1|1\.0\.0\.1|8\.8\.8\.8|8\.8\.4\.4)([\/#]|$)/i.test(t)
  }
  function filt(arr) {
    if (!Array.isArray(arr)) return arr
    return arr.filter(function (x) {
      return !isForeign(x)
    })
  }
  dns.nameserver = filt(dns.nameserver)
  dns.fallback = filt(dns.fallback)
  if (dns['proxy-server-nameserver'] != null)
    dns['proxy-server-nameserver'] = filt(dns['proxy-server-nameserver'])
  if (dns['default-nameserver'] != null) dns['default-nameserver'] = filt(dns['default-nameserver'])
  if (!Array.isArray(dns.nameserver) || dns.nameserver.length === 0) dns.nameserver = LOCAL.slice()
  if (
    dns['proxy-server-nameserver'] != null &&
    (!Array.isArray(dns['proxy-server-nameserver']) || dns['proxy-server-nameserver'].length === 0)
  ) {
    dns['proxy-server-nameserver'] = LOCAL.slice()
  }
  if (Array.isArray(dns['default-nameserver']) && dns['default-nameserver'].length === 0) {
    dns['default-nameserver'] = ['system'].concat(LOCAL)
  }
}

function ensureDnsFallbackChain(config) {
  if (!config || !config.dns) return
  var dns = config.dns
  if (dns.enable === false) return
  var ns = dns.nameserver
  var ps = dns['proxy-server-nameserver']
  if (!Array.isArray(ns) || ns.length === 0) return
  if (!dnsListHasChinesePublicDns(ns) && !dnsListHasChinesePublicDns(ps)) return

  var fb = dns.fallback
  if (!Array.isArray(fb)) dns.fallback = fb = []

  var i, entry
  for (i = 0; i < DNS_FALLBACK_DEFAULT_ENTRIES.length; i++) {
    entry = DNS_FALLBACK_DEFAULT_ENTRIES[i]
    if (fb.indexOf(entry) === -1) fb.push(entry)
  }

  var ff = dns['fallback-filter']
  if (ff == null || typeof ff !== 'object' || Array.isArray(ff)) {
    dns['fallback-filter'] = { geoip: true, 'geoip-code': 'CN' }
  }
}

/** 大陆网络勿把境外字面 IP DoH（1.1.1.1/8.8.8.8）插到 nameserver 首位，否则常见「直连超时→全站 DNS 挂」；保留订阅与 Verge dns_config 顺序。 */
function prependGlobalDnsWhenChineseTemplate(config) {
  void config
}

function main(config, profileName) {
  if (!config) return config

  /** 连接页里「哔哩哔哩港澳台」测失败时复制的一条 host（无协议、无路径）；勿填 bilibili.com / *.bilibili.com；留空则仅用静态 bstar/biliintl 补集 */
  var USER_EXPORT_BILI_INTL_HOST = ''

  if (Array.isArray(config['proxy-groups'])) {
    config['proxy-groups'] = config['proxy-groups'].filter(function (g) {
      if (!g || !g.name) return true
      if (/^UNLOCK_/i.test(g.name) && (!Array.isArray(g.proxies) || g.proxies.length === 0))
        return false
      return true
    })
  }

  stripBrokenDnsOfficialPlaceholders(config)
  ensureCursorFixProxyGroups(config)
  normalizeCursorFixAutoProxies(config)

  var list = allProxyGroups(config)
  var p = pickAutoPolicy(config)
  // 脚本早于部分合并时 proxy-groups 可能为空导致 GLOBAL；再按名称强绑机场常用组
  if (p === 'GLOBAL') {
    var gl0 = allProxyGroups(config)
    var fb0 = firstGroupNameMatching(gl0, /故障转移/)
    var lb0 = firstGroupNameMatching(gl0, /自动选择/)
    var dg0 = firstGroupNameMatching(gl0, /狗狗加速/)
    if (lb0) p = lb0
    else if (fb0) p = fb0
    else if (dg0) p = dg0
    else if (groupByName(gl0, 'CURSOR_AUTO')) p = 'CURSOR_AUTO'
  }
  // Verge 偶发在 proxy-groups 尚未并入时跑脚本 → pick 落到 GLOBAL；勿把整段 prepend 绑到字面 GLOBAL（连接里会显示 DomainGLOBAL）
  if (p === 'GLOBAL') {
    p = 'CURSOR_AUTO'
  }

  var ytPol = pickYtPremiumPolicy(config, p)
  var ytUsPol = firstGroupNameMatching(list, /自动选择/) || pickUsLeafProxy(config) || ytPol
  var twPol = pickTwHkPolicy(config, p)
  // WC/Reown 勿绑 CURSOR_AUTO：Merge 里该组末尾是 DIRECT，HK/JP 全挂时会 dial DIRECT 直连 AWS → 超时
  var glWc = allProxyGroups(config)
  var wcPol =
    firstGroupNameMatching(glWc, /自动选择/) ||
    firstGroupNameMatching(glWc, /故障转移/) ||
    firstGroupNameMatching(glWc, /狗狗加速/) ||
    p
  // Cursor 专线：优先 CURSOR_FIX_AUTO（流式友好）→ CURSOR_FIX → CURSOR_AUTO（会过滤 AnyTLS/Tuic）→ 故障转移 → 自动选择。
  var cursorPol =
    (groupUsable(glWc, 'CURSOR_FIX_AUTO') ? 'CURSOR_FIX_AUTO' : null) ||
    (groupByName(glWc, 'CURSOR_FIX_AUTO') ? 'CURSOR_FIX_AUTO' : null) ||
    (groupUsable(glWc, 'CURSOR_FIX') ? 'CURSOR_FIX' : null) ||
    (groupByName(glWc, 'CURSOR_FIX') ? 'CURSOR_FIX' : null) ||
    (groupUsable(glWc, 'CURSOR_AUTO') ? 'CURSOR_AUTO' : null) ||
    (groupByName(glWc, 'CURSOR_AUTO') ? 'CURSOR_AUTO' : null) ||
    firstGroupNameMatching(glWc, /故障转移/) ||
    firstGroupNameMatching(glWc, /cursor_fix_auto/i) ||
    firstGroupNameMatching(glWc, /cursor_fix/i) ||
    firstGroupNameMatching(glWc, /cursor_auto/i) ||
    firstGroupNameMatching(glWc, /cursor/i) ||
    firstGroupNameMatching(glWc, /自动选择/) ||
    p
  // Cursor 核心 API：优先 CURSOR_FIX_AUTO / CURSOR_AUTO（脚本会剔除 AnyTLS/Tuic 名）；勿优先 故障转移。
  var cursorCorePol =
    (groupUsable(glWc, 'CURSOR_FIX_AUTO') ? 'CURSOR_FIX_AUTO' : null) ||
    (groupByName(glWc, 'CURSOR_FIX_AUTO') ? 'CURSOR_FIX_AUTO' : null) ||
    (groupUsable(glWc, 'CURSOR_AUTO') ? 'CURSOR_AUTO' : null) ||
    (groupByName(glWc, 'CURSOR_AUTO') ? 'CURSOR_AUTO' : null) ||
    firstGroupNameMatching(glWc, /故障转移/) ||
    cursorPol

  var usExitPol = ytUsPol
  var gaStack = usExitPol
  var ttStack = usExitPol
  var msAuthStack = usExitPol

  // IMDS 先于 relay；relay 仍紧接其后以压过订阅里同后缀的宽规则
  var prepend = [
    'IP-CIDR,169.254.169.254/32,REJECT',
    'DST-PORT,1900,REJECT',
    'DOMAIN,www.google.com,' + gaStack,
    'DOMAIN,www.youtube.com,CURSOR_FIX',
    'DOMAIN,relay.walletconnect.org,' + wcPol,
    'DOMAIN-KEYWORD,walletconnect,' + wcPol,
    'DOMAIN-SUFFIX,walletconnect.org,' + wcPol,
    'DOMAIN-SUFFIX,walletconnect.com,' + wcPol,
    'DOMAIN-SUFFIX,reown.com,' + wcPol,
    'DOMAIN-SUFFIX,applicationinsights.azure.com,' + cursorPol,
    // 大陆站其余 *.bilibili.com 直连；解锁测「港澳台」会打 api.bilibili.com，必须走 twPol（见日志）。若「大陆」测变红再改策略。
    'DOMAIN,api.bilibili.com,' + twPol,
    'DOMAIN-SUFFIX,bilibili.com,DIRECT',
    'DOMAIN-SUFFIX,gamer.com.tw,' + twPol,
    'DOMAIN-SUFFIX,bahamut.com.tw,' + twPol,
    'DOMAIN,ani.gamer.com.tw,' + twPol,
    'DOMAIN-SUFFIX,bilibili.tv,' + twPol,
    'DOMAIN-SUFFIX,biliapi.com,' + twPol,
    'DOMAIN-SUFFIX,bstarstatic.com,' + twPol,
    'DOMAIN-SUFFIX,biliintl.com,' + twPol,
    'DOMAIN-SUFFIX,biliintl.co,' + twPol,
    'DOMAIN-SUFFIX,bilibili.co,' + twPol,
    'DOMAIN,p.bstarstatic.com,' + twPol,
    'DOMAIN,p-bstarstatic.akamaized.net,' + twPol,
    'DOMAIN,upos-bstar-mirrorakam.akamaized.net,' + twPol,
    'DOMAIN,upos-bstar1-mirrorakam.akamaized.net,' + twPol,
    // Claude/Anthropic 单独固定到 CURSOR_FIX，避免走 ♻️自动选择 时偶发 context deadline exceeded。
    'DOMAIN-SUFFIX,claude.ai,CURSOR_FIX',
    'DOMAIN-SUFFIX,anthropic.com,CURSOR_FIX',
    'DOMAIN-SUFFIX,claudeusercontent.com,CURSOR_FIX',
    'DOMAIN-SUFFIX,chat.openai.com,' + gaStack,
    'DOMAIN-SUFFIX,ios.chat.openai.com,' + gaStack,
    'DOMAIN-SUFFIX,api.openai.com,' + gaStack,
    'DOMAIN-SUFFIX,fast.com,' + p,
    'DOMAIN-SUFFIX,netflix.com,' + gaStack,
    'DOMAIN-SUFFIX,netflix.net,' + gaStack,
    'DOMAIN-SUFFIX,spotify.com,' + gaStack,
    'DOMAIN-SUFFIX,tiktok.com,' + ttStack,
    'DOMAIN-SUFFIX,tiktokv.us,' + usExitPol,
    'DOMAIN-SUFFIX,tiktokv.com,' + ttStack,
    'DOMAIN-SUFFIX,tiktokcdn-us.com,' + ttStack,
    'DOMAIN-SUFFIX,tiktokcdn.com,' + ttStack,
    'DOMAIN-SUFFIX,ttwstatic.com,' + ttStack,
    'DOMAIN-SUFFIX,byteoversea.com,' + ttStack,
    'DOMAIN-SUFFIX,musical.ly,' + ttStack,
    'DOMAIN-SUFFIX,primevideo.com,' + gaStack,
    'DOMAIN,disney.api.edge.bamgrid.com,' + usExitPol,
    'DOMAIN-SUFFIX,disneyplus.com,' + usExitPol,
    'DOMAIN-SUFFIX,disney-plus.net,' + usExitPol,
    'DOMAIN-SUFFIX,msftconnecttest.com,' + p,
    'DOMAIN-SUFFIX,msftncsi.com,' + p,
    // Premium 探针：早于 googleapis 宽后缀
    'DOMAIN-SUFFIX,youtubei.googleapis.com,' + gaStack,
    'DOMAIN-SUFFIX,clientservices.googleapis.com,' + gaStack,
    'DOMAIN-SUFFIX,oauthaccountmanager.googleapis.com,' + gaStack,
    'DOMAIN-SUFFIX,analytics.google.com,' + gaStack,
    'DOMAIN-SUFFIX,google-analytics.com,' + gaStack,
    'DOMAIN-SUFFIX,googletagmanager.com,' + gaStack,
    'DOMAIN-SUFFIX,lensfrontend-pa.googleapis.com,' + gaStack,
    'DOMAIN-SUFFIX,youtube.com,' + gaStack,
    'DOMAIN-SUFFIX,youtubekids.com,' + gaStack,
    'DOMAIN-SUFFIX,googlevideo.com,' + gaStack,
    'DOMAIN-SUFFIX,play.google.com,' + gaStack,
    'DOMAIN-SUFFIX,payments.google.com,' + gaStack,
    'DOMAIN-SUFFIX,gemini.google.com,' + gaStack,
    'DOMAIN-SUFFIX,aistudio.google.com,' + gaStack,
    'DOMAIN-SUFFIX,google.com,' + gaStack,
    'DOMAIN-SUFFIX,google.com.hk,' + gaStack,
    'DOMAIN-SUFFIX,googleapis.com,' + gaStack,
    'DOMAIN-SUFFIX,gstatic.com,' + gaStack,
    'DOMAIN-SUFFIX,gvt1.com,' + gaStack,
    'DOMAIN-SUFFIX,gvt2.com,' + gaStack,
    'DOMAIN-SUFFIX,ggpht.com,' + gaStack,
    'DOMAIN-SUFFIX,googleusercontent.com,' + gaStack,
    'DOMAIN-SUFFIX,music.youtube.com,' + gaStack,
    'DOMAIN-SUFFIX,ytimg.com,' + gaStack,
    'DOMAIN,dl.google.com,' + gaStack,
    'DOMAIN-SUFFIX,apple.com,' + gaStack,
    'DOMAIN-SUFFIX,icloud.com,' + gaStack,
    // GitHub：经 wcPol（直连易超时；与 Script.js 一致）
    'DOMAIN-SUFFIX,githubusercontent.com,' + wcPol,
    'DOMAIN,raw.githubusercontent.com,' + wcPol,
    'DOMAIN-SUFFIX,githubassets.com,' + wcPol,
    'DOMAIN-SUFFIX,github.com,' + wcPol,
    'DOMAIN-SUFFIX,github.io,' + wcPol,
    'DOMAIN-SUFFIX,ghcr.io,' + wcPol,
    // Node.js 开发链路常访问 IPFS / Jupiter，若落到订阅里的 PROCESS-NAME,node.exe 规则易被错误送入 CURSOR_AUTO
    // （出现 socks5 error code 2）。显式域名规则放在前面，优先于进程规则。
    'DOMAIN-SUFFIX,cloudflare-ipfs.com,' + wcPol,
    'DOMAIN-SUFFIX,ipfs.io,' + wcPol,
    'DOMAIN-SUFFIX,gateway.ipfs.io,' + wcPol,
    'DOMAIN-SUFFIX,jup.ag,' + p,
    'DOMAIN,price.jup.ag,' + p,
    'DOMAIN-SUFFIX,infura.io,' + p,
    'DOMAIN-SUFFIX,alchemy.com,' + p,
    'DOMAIN-SUFFIX,alchemyapi.io,' + p,
    'DOMAIN-SUFFIX,quicknode.com,' + p,
    // quiknode.pro：QuickNode RPC 主机名（与 quicknode.com 不同后缀）。部分地区直连会 TLS InternalError；与 infura/alchemy 一致走自动选择。
    // 若你方环境「代理反而握手失败」，可在订阅里把该行改回 DIRECT。
    'DOMAIN-SUFFIX,quiknode.pro,' + p,
    // Cursor 硬覆盖段：强制命中 CURSOR_FIX_AUTO，尽量避免 select 组手动项导致流式被缓冲。
    'DOMAIN,api2.cursor.sh,CURSOR_FIX_AUTO',
    'DOMAIN,api3.cursor.sh,CURSOR_FIX_AUTO',
    'DOMAIN,api4.cursor.sh,CURSOR_FIX_AUTO',
    'DOMAIN,agent.api5.cursor.sh,CURSOR_FIX_AUTO',
    'DOMAIN,prod.authentication.cursor.sh,CURSOR_FIX_AUTO',
    'DOMAIN,authenticator.cursor.sh,CURSOR_FIX_AUTO',
    'DOMAIN,repo42.cursor.sh,CURSOR_FIX_AUTO',
    'DOMAIN,downloads.cursor.com,CURSOR_FIX_AUTO',
    'DOMAIN,cursor-cdn.com,CURSOR_FIX_AUTO',
    'DOMAIN,marketplace.cursorapi.com,CURSOR_FIX_AUTO',
    'DOMAIN,knowledge-mcp.global.api.aws,CURSOR_FIX_AUTO',
    'DOMAIN-SUFFIX,cursorapi.com,CURSOR_FIX_AUTO',
    'DOMAIN-SUFFIX,cursor.sh,CURSOR_FIX_AUTO',
    'PROCESS-NAME,cursor.exe,CURSOR_FIX_AUTO',
    'PROCESS-NAME,Cursor.exe,CURSOR_FIX_AUTO',
    'PROCESS-NAME,cursor,CURSOR_FIX_AUTO',
    'PROCESS-NAME,anvil.exe,' + p,
    // Microsoft office/Edge / 体验遥测：与 Script 一致走 msAuthStack，先于 chrome/msedge 进程规则
    'DOMAIN,substrate.office.com,' + cursorPol,
    'DOMAIN,go.microsoft.com,' + msAuthStack,
    'DOMAIN-SUFFIX,edge.microsoft.com,' + msAuthStack,
    'DOMAIN,functional.events.data.microsoft.com,' + msAuthStack,
    'DOMAIN,activity.windows.com,' + msAuthStack,
    'DOMAIN,login.live.com,' + msAuthStack,
    'DOMAIN,account.microsoft.com,' + msAuthStack,
    'DOMAIN,login.microsoftonline.com,' + msAuthStack,
    'PROCESS-NAME,chrome.exe,' + p,
    'PROCESS-NAME,msedge.exe,' + p,
  ]

  ;(function appendExportBiliIntlHost() {
    var raw =
      typeof USER_EXPORT_BILI_INTL_HOST === 'string' ? USER_EXPORT_BILI_INTL_HOST.trim() : ''
    if (!raw) return
    var ux = raw
      .replace(/^https?:\/\//i, '')
      .split('/')[0]
      .split(':')[0]
      .toLowerCase()
      .replace(/\.$/, '')
    if (!ux || ux === 'bilibili.com' || ux.endsWith('.bilibili.com')) return
    if (!/^[a-z0-9][a-z0-9.-]*$/i.test(ux)) return
    var ins = -1
    var bi
    for (bi = 0; bi < prepend.length; bi++) {
      if (/^DOMAIN-SUFFIX,bilibili\.com,DIRECT/i.test(String(prepend[bi]))) {
        ins = bi + 1
        break
      }
    }
    if (ins < 0) return
    var fq = 'DOMAIN,' + ux + ',' + twPol
    for (bi = 0; bi < prepend.length; bi++) {
      if (ruleKey(prepend[bi]) === ruleKey(fq)) return
    }
    prepend.splice(ins, 0, fq)
  })()

  /** fake-ip-filter + msft 连接性探测走 system；activity.windows.com 已走代理，不强制 system DNS */
  function ensureMicrosoftProbeDns() {
    if (!config.dns) config.dns = {}
    var f = config.dns['fake-ip-filter']
    if (!Array.isArray(f)) config.dns['fake-ip-filter'] = f = []
    ;['ipv6.msftconnecttest.com', '*.ipv6.microsoft.com', 'ipv6.msftncsi.com'].forEach(function (
      x,
    ) {
      if (f.indexOf(x) === -1) f.push(x)
    })
    var pol = config.dns['nameserver-policy']
    if (!pol || typeof pol !== 'object' || Array.isArray(pol)) pol = {}
    config.dns['nameserver-policy'] = pol
    if (!pol['+.msftconnecttest.com']) pol['+.msftconnecttest.com'] = ['system']
    if (!pol['+.msftncsi.com']) pol['+.msftncsi.com'] = ['system']
  }

  function ensureGoogleYouTubeDnsPolicy() {
    if (!config.dns) config.dns = {}
    var pol = config.dns['nameserver-policy']
    if (!pol || typeof pol !== 'object' || Array.isArray(pol)) pol = {}
    config.dns['nameserver-policy'] = pol
    var trusted = ['223.5.5.5', '119.29.29.29']
    var keys = [
      '+.google.com',
      '+.youtube.com',
      '+.gstatic.com',
      '+.googlevideo.com',
      '+.ytimg.com',
    ]
    var ki
    for (ki = 0; ki < keys.length; ki++) {
      if (pol[keys[ki]] == null) pol[keys[ki]] = trusted.slice()
    }
  }

  /** Cloudflare generate_204：对叶子做 HEAD 时国内/AnyTLS 易失败。url-test / fallback / load-balance 的 group.url 及 proxy-providers.health-check.url 一律改 gstatic。 */
  function patchUrlTestProbesAwayFromCloudflare() {
    function cfProbe(u) {
      return /cloudflare\.com\/generate|cp\.cloudflare/i.test(String(u || ''))
    }
    function swapProbeUrl(obj) {
      if (!obj || obj.url == null) return
      if (!cfProbe(obj.url)) return
      obj.url = 'https://www.gstatic.com/generate_204'
      if (!obj.timeout || obj.timeout < 10000) obj.timeout = 10000
    }
    var groups = config['proxy-groups']
    if (Array.isArray(groups)) {
      var i, g
      for (i = 0; i < groups.length; i++) {
        g = groups[i]
        if (!g || !g.url) continue
        if (g.type !== 'url-test' && g.type !== 'fallback' && g.type !== 'load-balance') continue
        swapProbeUrl(g)
      }
    }
    var pvp = config['proxy-providers']
    if (pvp && typeof pvp === 'object' && !Array.isArray(pvp)) {
      var k, pv, hc
      for (k in pvp) {
        if (!Object.prototype.hasOwnProperty.call(pvp, k)) continue
        pv = pvp[k]
        hc = pv && pv['health-check']
        if (!hc || typeof hc !== 'object') continue
        swapProbeUrl(hc)
      }
    }
  }

  /** CURSOR_AUTO：排除 AnyTLS 与 Tuic；空则填非 Tuic 叶子或故障转移/自动选择。 */
  function ensureCursorAutoStreamSafe() {
    var groups = config['proxy-groups']
    if (!Array.isArray(groups)) return
    var i, g
    for (i = 0; i < groups.length; i++) {
      g = groups[i]
      if (!g || !Array.isArray(g.proxies)) continue
      if (g.name !== 'CURSOR_AUTO') continue
      g.proxies = g.proxies.filter(function (name) {
        var s = String(name)
        if (/anytls|tuic/i.test(s)) return false
        return true
      })
      g.proxies = filterOutDnsMasqueradeProxyNames(config, g.proxies)
      if (g.proxies.length === 0) {
        var fb = firstGroupNameMatching(groups, /故障转移/)
        var auto = firstGroupNameMatching(groups, /自动选择/)
        var leaves = pickStreamSafeProxyLeaves(config).filter(function (n) {
          return !/anytls|tuic/i.test(String(n))
        })
        g.proxies = leaves.length ? leaves : [fb, auto, 'DIRECT'].filter(Boolean)
      }
      g.url = 'https://www.gstatic.com/generate_204'
      if (!g.timeout || g.timeout < 10000) g.timeout = 10000
      if (g.tolerance === undefined || g.tolerance === null) g.tolerance = 80
      break
    }
  }

  function applyNetTuning() {
    var ec = config['external-controller']
    if (ec === '' || ec == null) {
      config['external-controller'] = '127.0.0.1:9097'
    }
    config.ipv6 = false
    if (!config.sniffer) {
      config.sniffer = {
        enable: true,
        'force-dns-mapping': true,
        'parse-pure-ip': true,
        'override-destination': true,
        sniff: {
          TLS: { ports: [443, 8443] },
          HTTP: {
            ports: [80, 8080, 8081, 8082, 8083, 8084, 8085, 8086, 8087, 8088, 8089, 8090, 8880],
          },
        },
      }
    } else {
      config.sniffer.enable = true
      config.sniffer['force-dns-mapping'] = true
      config.sniffer['parse-pure-ip'] = true
      config.sniffer['override-destination'] = true
    }
    prependGlobalDnsWhenChineseTemplate(config)
    stripForeignLiteralDnsEndpoints(config)
    ensureDnsFallbackChain(config)
    ensureMicrosoftProbeDns()
    ensureGoogleYouTubeDnsPolicy()
    patchUrlTestProbesAwayFromCloudflare()
    ensureCursorAutoStreamSafe()
  }

  var rules = config.rules
  if (!Array.isArray(rules)) {
    config.rules = prepend.slice()
    applyNetTuning()
    return config
  }

  rules = stripOldInjected(rules, prepend)
  rules = filterWcGlobalRules(rules)
  rules = filterGoogleFamilyDirectRules(rules)
  config.rules = prepend.concat(rules)
  applyNetTuning()
  return config
}
