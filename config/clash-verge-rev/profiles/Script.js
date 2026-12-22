// 全局扩展脚本（Verge「全局扩展脚本」）：与 profiles/swmqCVqEyh6Z.js 同逻辑，保证只跑全局脚本时也不会把流量送进 GLOBAL
// 解锁：YouTube 美国叶子 → ytPol；api.bilibili.com→twPol；其余 *.bilibili.com DIRECT；港澳台 bilibili.tv / bstar / gamer twPol。
// 有订阅时默认 p：♻️自动选择（Cursor/npm/测速等非账号敏感）；WalletConnect/Azure 等 wcPol。usExitPol：有「自动选择」组时优先走池（避免单叶 🇺🇸29 等 AnyTLS 全挂）；否则 pickUsLeaf→gaStack+ttStack+msAuthStack+Disney+TikTok+tiktokv.us 同出口。要固定美叶可把下面 ytUsPol 改回 pickUsLeaf 优先。
// 时区：见 tools/align-windows-timezone.ps1；走「以 IP 为准」闭环时可不改 Windows 时区。
// DNS：订阅合并里常带 tls://1.1.1.1 / 8.8.8.8（DoT :853），在大陆会走 MATCH→代理产生噪声；脚本剔除这些字面 IP 端点并补 223/119 fallback；保留 cloudflare-dns.com 等域名型上游（由系统解析）。
// 同步：`yarn sync:clash-verge-rev` → Verge `profiles`；刷新订阅。若日志出现 bind 9097/7897/53「Only one usage」：先托盘退出 Verge，再 `yarn stop:verge-mihomo-orphans`，重开 Verge。
// Cursor：TUN 会绕过 WinINet bypass；订阅无 Hy2 时 CURSOR_FIX_AUTO 全是 AnyTLS → Chat/Agent 流式被缓冲。脚本将 Cursor 域名/进程一律 DIRECT，并配合 `yarn patch:verge-cursor-bypass`。
// 169.254.169.254：Azure IMDS，仅云主机内可达；本机 azmcp 等走订阅里 169.254/16→DIRECT 会反复 connectex unreachable。prepend 首条 REJECT 快速失败；若在 Azure VM + TUN 且需 IMDS，请删该条或把订阅中更宽规则置后。
// Verge「解锁测试 → YouTube Premium」：客户端请求的是 /premium 并解析 HTML；遇欧盟 Cookie 同意页、超时或 CVR 侧检测与内核/重定向变化时会显示「测试失败」，与「www.youtube.com 已走 ytPol」可并存——以浏览器能否开 Premium 为准（讨论见 clash-verge-rev#6204）。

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

/** 港澳台站点要稳定台出口；♻️自动选择按全球延迟常选美/日。若订阅含 4/5 台湾叶子节点，规则可直接写出站名。 */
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
  /** 29 易 4430 i/o timeout 时仍被优先会拖死整段 gaStack；其余美叶先试 */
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
 * 规则里硬编码 CURSOR_FIX 时，合并配置必须存在对应 proxy-group；否则 Mihomo 校验失败，
 * Verge 会退回「最小配置」→ UI 规则/连接为空。订阅未带该组时由脚本注入。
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
 * 订阅里自带的 CURSOR_FIX_AUTO 常被 url-test 选到 AnyTLS/混合(M)/socks 不稳节点；有可用候选时整池替换为 type 白名单叶子；并统一为 fallback 顺序切换。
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
  appendUltimateFallbacksToCursorFixAuto(config)
}

/** Cursor API：Hy2 池优先；TUN 下 DIRECT 对 SSE 会缓冲（Chat/Agent 诊断失败），故不放 DIRECT。 */
function ensureCursorStreamPolicyGroup(config) {
  if (!config) return
  if (!Array.isArray(config['proxy-groups'])) config['proxy-groups'] = []
  var list = allProxyGroups(config)
  if (groupByName(list, 'CURSOR_STREAM')) return

  var chain = []
  if (groupByName(list, 'CURSOR_FIX_AUTO') || groupUsable(list, 'CURSOR_FIX_AUTO'))
    chain.push('CURSOR_FIX_AUTO')
  var autoNm = firstGroupNameMatching(list, /自动选择/)
  var fbNm = firstGroupNameMatching(list, /故障转移/)
  if (autoNm) chain.push(autoNm)
  if (fbNm) chain.push(fbNm)
  if (chain.length === 0) chain.push('DIRECT')

  config['proxy-groups'].push({
    name: 'CURSOR_STREAM',
    type: 'fallback',
    proxies: chain,
    url: 'https://www.gstatic.com/generate_204',
    interval: 45,
    lazy: false,
    timeout: 15000,
  })
}

/** 订阅里 CURSOR_STREAM 若含 DIRECT，TUN fake-ip 路径会缓冲 Chat/Agent SSE。 */
function normalizeCursorStreamNoDirect(config) {
  var groups = config && config['proxy-groups']
  if (!Array.isArray(groups)) return
  var i, g, list, chain, autoNm, fbNm
  for (i = 0; i < groups.length; i++) {
    g = groups[i]
    if (!g || g.name !== 'CURSOR_STREAM' || !Array.isArray(g.proxies)) continue
    g.proxies = g.proxies.filter(function (name) {
      return String(name).toUpperCase() !== 'DIRECT'
    })
    if (g.proxies.length > 0) break
    list = allProxyGroups(config)
    chain = []
    if (groupByName(list, 'CURSOR_FIX_AUTO') || groupUsable(list, 'CURSOR_FIX_AUTO'))
      chain.push('CURSOR_FIX_AUTO')
    autoNm = firstGroupNameMatching(list, /自动选择/)
    fbNm = firstGroupNameMatching(list, /故障转移/)
    if (autoNm) chain.push(autoNm)
    if (fbNm) chain.push(fbNm)
    g.proxies = chain.length ? chain : ['DIRECT']
    break
  }
}

/** yarn dev / Anvil / Uniswap：禁止 CURSOR_AUTO 的 DIRECT（大陆 TLS 超时）；走 故障转移→自动选择→Hy2。 */
function ensureDevProxyGroup(config) {
  if (!config) return
  if (!Array.isArray(config['proxy-groups'])) config['proxy-groups'] = []
  var list = allProxyGroups(config)
  if (groupByName(list, 'DEV_PROXY')) return
  var chain = []
  var fbNm = firstGroupNameMatching(list, /故障转移/)
  var autoNm = firstGroupNameMatching(list, /自动选择/)
  if (fbNm) chain.push(fbNm)
  if (autoNm) chain.push(autoNm)
  if (groupByName(list, 'CURSOR_FIX_AUTO') || groupUsable(list, 'CURSOR_FIX_AUTO'))
    chain.push('CURSOR_FIX_AUTO')
  var dogNm = firstGroupNameMatching(list, /狗狗加速/)
  if (dogNm) chain.push(dogNm)
  if (chain.length === 0) return
  config['proxy-groups'].push({
    name: 'DEV_PROXY',
    type: 'fallback',
    proxies: chain,
    url: 'https://www.gstatic.com/generate_204',
    interval: 45,
    lazy: false,
    timeout: 15000,
  })
}

/** (M) 混合中继在日志里常见 socks5 TIMEOUT；url-test/fallback 池里有其它叶子时剔除。 */
function filterMixedRelayFromUrlTestGroups(config) {
  var groups = config && config['proxy-groups']
  if (!Array.isArray(groups)) return
  var i, g, pl, j, nm, keptMixed
  for (i = 0; i < groups.length; i++) {
    g = groups[i]
    if (!g || (g.type !== 'url-test' && g.type !== 'fallback')) continue
    pl = g.proxies
    if (!Array.isArray(pl) || pl.length === 0) continue
    keptMixed = false
    for (j = 0; j < pl.length; j++) {
      nm = String(pl[j])
      if (/^[♻️🔯]|^CURSOR|^狗狗|^UNLOCK|^GLOBAL$|^DIRECT$|^REJECT$|^AnyTLS$|^Tuic$|^M$|^专线$|^🔥/i.test(nm))
        continue
      if (!isLikelyMixedRelayName(nm)) {
        keptMixed = true
        break
      }
    }
    if (!keptMixed) continue
    g.proxies = pl.filter(function (nm) {
      var s = String(nm)
      if (/^[♻️🔯]|^CURSOR|^狗狗|^UNLOCK|^GLOBAL$|^DIRECT$|^REJECT$|^AnyTLS$|^Tuic$|^M$|^专线$|^🔥/i.test(s))
        return true
      return !isLikelyMixedRelayName(s)
    })
  }
}

/** 非 M 子组的 select 里去掉 (M) 叶子，避免列表重复；手选走 M 组即可。 */
function filterMixedRelayFromSelectGroups(config) {
  var groups = config && config['proxy-groups']
  if (!Array.isArray(groups)) return
  var i, g, pl
  for (i = 0; i < groups.length; i++) {
    g = groups[i]
    if (!g || g.type !== 'select') continue
    if (String(g.name) === 'M') continue
    pl = g.proxies
    if (!Array.isArray(pl)) continue
    g.proxies = pl.filter(function (nm) {
      return !isLikelyMixedRelayName(nm)
    })
  }
}

/**
 * mieru/(M) 混合中继不稳；Clash Verge 一键测速对单节点用内置 http://cp.cloudflare.com/generate_204，
 * 与 url-test 组上的 gstatic 无关 → 从整表剔除，M 组无节点时回退 DIRECT。
 */
function pruneMieruMixedRelayProxies(config) {
  var proxies = config && config.proxies
  if (!Array.isArray(proxies)) return
  var removed = {}
  var i, px, nm, groups, g, j
  for (i = proxies.length - 1; i >= 0; i--) {
    px = proxies[i]
    if (!px || px.name == null) continue
    nm = String(px.name)
    if (String(px.type || '').toLowerCase() === 'mieru' || isLikelyMixedRelayName(nm)) {
      removed[nm] = true
      proxies.splice(i, 1)
    }
  }
  if (!Object.keys(removed).length) return
  groups = config['proxy-groups']
  if (!Array.isArray(groups)) return
  for (i = 0; i < groups.length; i++) {
    g = groups[i]
    if (!g || !Array.isArray(g.proxies)) continue
    g.proxies = g.proxies.filter(function (n) {
      return !removed[String(n)]
    })
    if (String(g.name) === 'M' && g.proxies.length === 0) g.proxies = ['DIRECT']
  }
}

var GSTATIC_PROBE_URL = 'https://www.gstatic.com/generate_204'

function isCloudflareGenerate204Probe(u) {
  var s = String(u || '')
  return /generate_204/i.test(s) && /cloudflare/i.test(s)
}

function swapHealthProbeUrl(obj) {
  if (!obj || obj.url == null) return false
  if (!isCloudflareGenerate204Probe(obj.url)) return false
  obj.url = GSTATIC_PROBE_URL
  if (!obj.timeout || obj.timeout < 10000) obj.timeout = 10000
  return true
}

/** Cloudflare generate_204 探测改 gstatic；所有带 url 的 proxy-group + proxy-providers.health-check。 */
function patchUrlTestProbesAwayFromCloudflare(config) {
  if (!config) return
  var groups = config['proxy-groups']
  if (Array.isArray(groups)) {
    var i, g
    for (i = 0; i < groups.length; i++) {
      g = groups[i]
      if (!g) continue
      if (g.interval && (!g.url || isCloudflareGenerate204Probe(g.url))) {
        g.url = GSTATIC_PROBE_URL
        if (!g.timeout || g.timeout < 10000) g.timeout = 10000
      }
      if (swapHealthProbeUrl(g)) {
        if (g.type === 'url-test' || g.type === 'fallback' || g.type === 'load-balance') {
          g.lazy = false
          if (!g.interval || g.interval > 600) g.interval = 600
        }
      }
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
      swapHealthProbeUrl(hc)
    }
  }
}

/** Merge 末条 MATCH：CURSOR_AUTO 小池易超时；GLOBAL 跟托盘手选死节点 → 改 狗狗加速.com / 自动选择。 */
function patchMatchRuleAwayFromCursorAuto(config, fallbackPol) {
  if (!config || !Array.isArray(config.rules)) return
  var list = allProxyGroups(config)
  var dog = firstGroupNameMatching(list, /狗狗加速/)
  var auto = firstGroupNameMatching(list, /自动选择/)
  var stable = dog || fallbackPol || auto
  if (!stable) return
  var i, r, parts, pol
  for (i = 0; i < config.rules.length; i++) {
    r = config.rules[i]
    if (typeof r !== 'string') continue
    parts = r.trim().split(',')
    if (parts.length < 2 || parts[0].trim().toUpperCase() !== 'MATCH') continue
    pol = parts.slice(1).join(',').trim()
    if (pol === 'CURSOR_AUTO' || pol === 'GLOBAL') config.rules[i] = 'MATCH,' + stable
  }
}

function appendUltimateFallbacksToCursorFixAuto(config) {
  var list = allProxyGroups(config)
  var g = groupByName(list, 'CURSOR_FIX_AUTO')
  if (!g || !Array.isArray(g.proxies)) return
  var extras = []
  var autoNm = firstGroupNameMatching(list, /自动选择/)
  var fbNm = firstGroupNameMatching(list, /故障转移/)
  if (autoNm) extras.push(autoNm)
  if (fbNm) extras.push(fbNm)
  if (groupUsable(list, 'CURSOR_AUTO')) extras.push('CURSOR_AUTO')
  var seen = {}
  var i, nm
  for (i = 0; i < g.proxies.length; i++) seen[String(g.proxies[i])] = 1
  for (i = 0; i < extras.length; i++) {
    nm = extras[i]
    if (!nm || seen[nm]) continue
    seen[nm] = 1
    g.proxies.push(nm)
  }
}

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

/** 去掉 Merge 里 PROCESS-NAME,node.exe/anvil.exe（脚本 prepend 已覆盖，避免重复规则干扰排查）。 */
function filterDevProcessOverrideRules(rules) {
  if (!Array.isArray(rules)) return []
  return rules.filter(function (line) {
    if (typeof line !== 'string') return true
    return !/^PROCESS-NAME,(node|anvil)\.exe,/i.test(line.trim())
  })
}

/** 去掉订阅/Merge 里把 Cursor 族指到代理组的行（脚本 prepend 已 DIRECT，避免后续重复规则干扰嗅探兜底） */
function filterCursorProxyRules(rules) {
  if (!Array.isArray(rules)) return []
  return rules.filter(function (line) {
    if (typeof line !== 'string') return true
    var t = line.trim()
    if (!/cursor\.(sh|com)|cursorapi\.com|PROCESS-NAME,cursor/i.test(t)) return true
    var parts = t.split(',')
    var pol = parts.length ? parts[parts.length - 1].trim().toUpperCase() : ''
    if (pol === 'DIRECT' || pol === 'REJECT') return true
    return false
  })
}

/** 去掉订阅里把 Google/YouTube/GitHub 族指到 ♻️自动选择/故障转移 的重复行（脚本 prepend 已覆盖；留着易误导且叠 DNS 噪声）。 */
function filterSubscriptionGoogleYoutubeProxyRules(rules) {
  if (!Array.isArray(rules)) return []
  return rules.filter(function (line) {
    if (typeof line !== 'string') return true
    var parts = line.trim().split(',')
    if (parts.length < 3) return true
    var pol = parts[parts.length - 1].trim()
    if (pol !== '♻️自动选择' && pol !== '🔯故障转移' && !/自动选择|故障转移/.test(pol)) return true
    var head = line.toLowerCase()
    if (
      /google|youtube|gstatic|googleapis|googlevideo|ytimg|github|githubassets|githubusercontent|raw\.githubusercontent|ghcr\.io/.test(
        head,
      )
    )
      return false
    return true
  })
}

/** 去掉订阅里把 Google/YouTube 主站族指到 DIRECT 的行（易叠 DNS 污染→假 IP→dial DIRECT 超时）；保留 safebrowsing / 国内 google.cn 等 */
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

/** 订阅里出现国内公共 DNS（含 DoH 域名），用于判断是否补 dns.fallback */
function dnsListHasChinesePublicDns(arr) {
  if (!Array.isArray(arr)) return false
  return /223\.5\.5\.5|223\.6\.6\.6|alidns|doh\.pub|dot\.pub|114\.114/i.test(arr.join('\n'))
}

/** Mihomo 运行时 fallback：大陆网络优先本地可达 DNS，避免 853/DoH 出口噪声与超时。 */
var DNS_FALLBACK_DEFAULT_ENTRIES = ['223.5.5.5', '119.29.29.29']

/** 剔除订阅里的 Cloudflare/Google 字面 IP DoT/DoH（避免 mihomo→1.1.1.1:853 走 MATCH→CURSOR_AUTO）；default 仅删裸 IP，保留 system/dhcp。 */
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

/** fake-ip + 大陆 DNS：勿 respect-rules / 8.8.8.8 / system 污染 → google 假 IP（185.45.x 等）直连超时。 */
function ensureChinaSafeDnsResolver(config) {
  if (!config || !config.dns || config.dns.enable === false) return
  var dns = config.dns
  dns.ipv6 = false
  config.ipv6 = false
  dns['respect-rules'] = false
  stripForeignLiteralDnsEndpoints(config)
  dns['default-nameserver'] = ['223.5.5.5', '119.29.29.29']
  function chinaFirst(arr) {
    if (!Array.isArray(arr)) return arr
    var preferred = []
    var rest = []
    var i, s
    for (i = 0; i < arr.length; i++) {
      s = String(arr[i])
      if (/^(1\.1\.1\.1|1\.0\.0\.1|8\.8\.8\.8|8\.8\.4\.4|system|dhcp:)/i.test(s.trim())) continue
      if (/alidns|doh\.pub|223\.5\.|223\.6\.|119\.29\./i.test(s)) preferred.push(arr[i])
      else rest.push(arr[i])
    }
    var out = preferred.concat(rest)
    return out.length
      ? out
      : ['https://dns.alidns.com/dns-query', 'https://doh.pub/dns-query', '223.5.5.5', '119.29.29.29']
  }
  dns.nameserver = chinaFirst(dns.nameserver)
  if (dns['proxy-server-nameserver'] != null)
    dns['proxy-server-nameserver'] = chinaFirst(dns['proxy-server-nameserver'])
  var ff = dns['fallback-filter']
  if (ff && typeof ff === 'object' && !Array.isArray(ff) && Array.isArray(ff.domain)) delete ff.domain
}

/** 含国内 DNS 模板时保证存在 dns.fallback 并补本地可达项；订阅已有项保留且去重追加。fallback-filter 仅在为 null/非对象时写最小默认。 */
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

  /** 连接页里「哔哩哔哩港澳台」测失败时复制的一条 host；勿填 bilibili.com / *.bilibili.com；留空则仅用静态 bstar/biliintl 补集 */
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
  ensureCursorStreamPolicyGroup(config)
  ensureDevProxyGroup(config)
  patchUrlTestProbesAwayFromCloudflare(config)

  var list = allProxyGroups(config)
  var p = pickAutoPolicy(config)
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
  if (p === 'GLOBAL') {
    p = 'CURSOR_AUTO'
  }

  var ytPol = pickYtPremiumPolicy(config, p)
  var ytUsPol =
    (groupUsable(list, 'CURSOR_AUTO') ? 'CURSOR_AUTO' : null) ||
    (groupByName(list, 'CURSOR_AUTO') ? 'CURSOR_AUTO' : null) ||
    firstGroupNameMatching(list, /自动选择/) ||
    pickUsLeafProxy(config) ||
    ytPol
  var twPol = pickTwHkPolicy(config, p)
  var glWc = allProxyGroups(config)
  var wcPol =
    (groupUsable(glWc, 'CURSOR_AUTO') ? 'CURSOR_AUTO' : null) ||
    (groupByName(glWc, 'CURSOR_AUTO') ? 'CURSOR_AUTO' : null) ||
    firstGroupNameMatching(glWc, /故障转移/) ||
    firstGroupNameMatching(glWc, /狗狗加速/) ||
    firstGroupNameMatching(glWc, /自动选择/) ||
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
  // TUN 下 WinINet bypass 不生效；Chat/Agent SSE 须 Hy2 池（DIRECT 经 fake-ip 会缓冲流式包）。
  var cursorDirectPol = 'DIRECT'
  var cursorApiPol = groupByName(allProxyGroups(config), 'CURSOR_STREAM') ? 'CURSOR_STREAM' : cursorCorePol
  var cursorSsePol =
    (groupUsable(glWc, 'CURSOR_FIX_AUTO') ? 'CURSOR_FIX_AUTO' : null) ||
    (groupByName(glWc, 'CURSOR_FIX_AUTO') ? 'CURSOR_FIX_AUTO' : null) ||
    (groupUsable(glWc, 'CURSOR_FIX') ? 'CURSOR_FIX' : null) ||
    (groupByName(glWc, 'CURSOR_FIX') ? 'CURSOR_FIX' : null) ||
    cursorApiPol
  var devPol =
    (groupByName(allProxyGroups(config), 'DEV_PROXY') ? 'DEV_PROXY' : null) ||
    firstGroupNameMatching(glWc, /故障转移/) ||
    firstGroupNameMatching(glWc, /自动选择/) ||
    p

  var prepend = [
    'IP-CIDR,169.254.169.254/32,REJECT',
    'DST-PORT,1900,REJECT',
    'DOMAIN,ipv6.msftconnecttest.com,REJECT',
    'DOMAIN,ipv6.msftncsi.com,REJECT',
    'DOMAIN,www.google.com,' + gaStack,
    'DOMAIN,www.youtube.com,CURSOR_FIX',
    'DOMAIN,relay.walletconnect.org,' + devPol,
    'DOMAIN-KEYWORD,walletconnect,' + devPol,
    'DOMAIN-SUFFIX,walletconnect.org,' + devPol,
    'DOMAIN-SUFFIX,walletconnect.com,' + devPol,
    'DOMAIN-SUFFIX,reown.com,' + devPol,
    'DOMAIN-SUFFIX,applicationinsights.azure.com,' + cursorPol,
    // 大陆站其余 *.bilibili.com 直连；港澳台解锁测会请求 api.bilibili.com，须 twPol。若大陆测变红再调整。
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
    // fast.com：多为测速/探针；绑 gaStack 单叶子易 context deadline exceeded → 解锁套件超时
    'DOMAIN-SUFFIX,fast.com,' + p,
    'DOMAIN-SUFFIX,netflix.com,' + gaStack,
    'DOMAIN-SUFFIX,netflix.net,' + gaStack,
    'DOMAIN-SUFFIX,spotify.com,' + gaStack,
    // —— TikTok 栈：一律 ttStack（早于 chrome 进程），App/Web 同出口 ——
    'DOMAIN-SUFFIX,tiktok.com,' + ttStack,
    // mon*.tiktokv.us：美区 API，与 usExitPol 同叶
    'DOMAIN-SUFFIX,tiktokv.us,' + usExitPol,
    'DOMAIN-SUFFIX,tiktokv.com,' + ttStack,
    'DOMAIN-SUFFIX,tiktokcdn-us.com,' + ttStack,
    'DOMAIN-SUFFIX,tiktokcdn.com,' + ttStack,
    'DOMAIN-SUFFIX,ttwstatic.com,' + ttStack,
    // 客户端/国际业务常见主机名，避免仅命中进程规则导致地区漂移
    'DOMAIN-SUFFIX,byteoversea.com,' + ttStack,
    'DOMAIN-SUFFIX,musical.ly,' + ttStack,
    'DOMAIN-SUFFIX,primevideo.com,' + gaStack,
    // Disney+：与美区 IP 闭环同叶（与 gaStack）；若单叶风控再改回 p
    'DOMAIN,disney.api.edge.bamgrid.com,' + usExitPol,
    'DOMAIN-SUFFIX,disneyplus.com,' + usExitPol,
    'DOMAIN-SUFFIX,disney-plus.net,' + usExitPol,
    'DOMAIN-SUFFIX,cursor.com,' + cursorDirectPol,
    'DOMAIN-SUFFIX,status.cursor.com,' + cursorDirectPol,
    'DOMAIN-SUFFIX,coingecko.com,' + devPol,
    'DOMAIN-SUFFIX,www.coingecko.com,' + devPol,
    'DOMAIN-SUFFIX,registry.npmjs.org,' + cursorPol,
    'DOMAIN-SUFFIX,npmjs.org,' + cursorPol,
    'DOMAIN-SUFFIX,msftconnecttest.com,DIRECT',
    'DOMAIN-SUFFIX,msftncsi.com,DIRECT',
    // —— gaStack：Google / Apple 账号与内容同叶（早于 googleapis 宽后缀）——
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
    // GitHub：经 wcPol（直连在多数网络对 20.205.x 等会 i/o timeout；公司内可直连时再改 DIRECT）
    'DOMAIN-SUFFIX,githubusercontent.com,' + wcPol,
    'DOMAIN,raw.githubusercontent.com,' + wcPol,
    'DOMAIN-SUFFIX,githubassets.com,' + wcPol,
    'DOMAIN-SUFFIX,github.com,' + wcPol,
    'DOMAIN-SUFFIX,github.io,' + wcPol,
    'DOMAIN-SUFFIX,ghcr.io,' + wcPol,
    // yarn dev / Anvil / Uniswap：显式域名 + node.exe 进程规则，避免 Merge 的 PROCESS-NAME,node.exe → CURSOR_AUTO[DIRECT]。
    'DOMAIN-SUFFIX,gateway.uniswap.org,' + devPol,
    'DOMAIN,graphql.interface.gateway.uniswap.org,' + devPol,
    'DOMAIN-SUFFIX,uniswap.org,' + devPol,
    'DOMAIN-SUFFIX,thegraph.com,' + devPol,
    'DOMAIN-SUFFIX,ankr.com,' + devPol,
    'DOMAIN,prodregistryv2.org,' + devPol,
    'DOMAIN,featureassets.org,' + devPol,
    'DOMAIN-SUFFIX,statsigapi.net,' + devPol,
    'DOMAIN-SUFFIX,cloudflare-dns.com,' + devPol,
    'DOMAIN-SUFFIX,amazonaws.com,' + devPol,
    // Node.js 开发链路常访问 IPFS / Jupiter；显式域名规则放在 PROCESS-NAME,node.exe 之前。
    'DOMAIN-SUFFIX,cloudflare-ipfs.com,' + devPol,
    'DOMAIN-SUFFIX,ipfs.io,' + devPol,
    'DOMAIN-SUFFIX,gateway.ipfs.io,' + devPol,
    'DOMAIN-SUFFIX,jup.ag,' + devPol,
    'DOMAIN,price.jup.ag,' + devPol,
    'DOMAIN-SUFFIX,infura.io,' + devPol,
    'DOMAIN-SUFFIX,alchemy.com,' + devPol,
    'DOMAIN-SUFFIX,alchemyapi.io,' + devPol,
    'DOMAIN-SUFFIX,quicknode.com,' + devPol,
    'DOMAIN-SUFFIX,quiknode.pro,' + devPol,
    'PROCESS-NAME,anvil.exe,' + devPol,
    'PROCESS-NAME,node.exe,' + devPol,
    // Cursor SSE（Chat/Agent）：api2/agent.api5 固定 Hy2 池，避免 CURSOR_STREAM[DIRECT] 缓冲。
    'DOMAIN,api2.cursor.sh,' + cursorSsePol,
    'DOMAIN,agent.api5.cursor.sh,' + cursorSsePol,
    // Cursor API 其余：CURSOR_STREAM（Hy2→自动选择，无 DIRECT）。
    'DOMAIN,api3.cursor.sh,' + cursorApiPol,
    'DOMAIN,api4.cursor.sh,' + cursorApiPol,
    'DOMAIN,prod.authentication.cursor.sh,' + cursorApiPol,
    'DOMAIN,authenticator.cursor.sh,' + cursorApiPol,
    'DOMAIN,repo42.cursor.sh,' + cursorApiPol,
    'DOMAIN,downloads.cursor.com,' + cursorApiPol,
    'DOMAIN,cursor-cdn.com,' + cursorApiPol,
    'DOMAIN,marketplace.cursorapi.com,' + cursorApiPol,
    'DOMAIN,knowledge-mcp.global.api.aws,' + cursorApiPol,
    'DOMAIN-SUFFIX,cursorapi.com,' + cursorApiPol,
    'DOMAIN-SUFFIX,cursor.sh,' + cursorApiPol,
    'PROCESS-NAME,cursor.exe,' + cursorApiPol,
    'PROCESS-NAME,Cursor.exe,' + cursorApiPol,
    'PROCESS-NAME,cursor,' + cursorApiPol,
    // 避免 Match/,CURSOR_AUTO 误接 telemetry / Adobe / 证书 CRL
    'DOMAIN,settings-win.data.microsoft.com,' + msAuthStack,
    'DOMAIN-SUFFIX,data.microsoft.com,' + msAuthStack,
    'DOMAIN-SUFFIX,vortex.data.microsoft.com,' + msAuthStack,
    'DOMAIN-SUFFIX,adobe.io,' + p,
    'DOMAIN-SUFFIX,adobe.com,' + p,
    'DOMAIN-SUFFIX,metamask.io,' + p,
    'DOMAIN-SUFFIX,metamask.com,' + p,
    'DOMAIN-SUFFIX,digicert.com,DIRECT',
    'DOMAIN-SUFFIX,akamaized.net,' + p,
    'DOMAIN,api.msn.cn,DIRECT',
    'DOMAIN-SUFFIX,msn.cn,DIRECT',
    'DOMAIN-SUFFIX,mm.bing.net,DIRECT',
    'DOMAIN,config.edge.skype.com,' + msAuthStack,
    // Edge/WebView / 体验遥测：Office/Edge 与 activity.windows.com 走 msAuthStack（部分网络直连超时）
    'DOMAIN,substrate.office.com,' + cursorDirectPol,
    'DOMAIN,go.microsoft.com,' + msAuthStack,
    'DOMAIN-SUFFIX,edge.microsoft.com,' + msAuthStack,
    'DOMAIN,functional.events.data.microsoft.com,' + msAuthStack,
    'DOMAIN,activity.windows.com,' + msAuthStack,
    // —— msAuthStack：MSA / Entra，早于 chrome，与 usExitPol 同叶 ——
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

  /** Windows 关 IPv6 时 IPv6 探测域名无 A 记录 → REJECT；www.msftconnecttest.com 仍走 system/DIRECT。 */
  function ensureMicrosoftProbeDns() {
    if (!config.dns) config.dns = {}
    var ipv6Msft = ['ipv6.msftconnecttest.com', '*.ipv6.microsoft.com', 'ipv6.msftncsi.com']
    var f = config.dns['fake-ip-filter']
    if (Array.isArray(f)) {
      config.dns['fake-ip-filter'] = f.filter(function (x) {
        return ipv6Msft.indexOf(String(x)) === -1
      })
    }
    var pol = config.dns['nameserver-policy']
    if (!pol || typeof pol !== 'object' || Array.isArray(pol)) pol = {}
    config.dns['nameserver-policy'] = pol
    if (!pol['+.msftconnecttest.com']) pol['+.msftconnecttest.com'] = ['system']
    if (!pol['+.msftncsi.com']) pol['+.msftncsi.com'] = ['system']
  }

  /** Cursor 直连：跳过 fake-ip，用大陆可达 DNS 解析真实 AWS IP，避免 198.18.0.x 与 3s DNS 超时 */
  function ensureCursorDirectDns() {
    if (!config.dns) config.dns = {}
    var f = config.dns['fake-ip-filter']
    if (!Array.isArray(f)) config.dns['fake-ip-filter'] = f = []
    ;['+.cursor.sh', '+.cursor.com', '+.cursorapi.com'].forEach(function (x) {
      if (f.indexOf(x) === -1) f.push(x)
    })
    var pol = config.dns['nameserver-policy']
    if (!pol || typeof pol !== 'object' || Array.isArray(pol)) pol = {}
    config.dns['nameserver-policy'] = pol
    var trusted = ['223.5.5.5', '119.29.29.29']
    ;['+.cursor.sh', '+.cursor.com', '+.cursorapi.com'].forEach(function (key) {
      if (pol[key] == null) pol[key] = trusted.slice()
    })
  }

  /** Google/YouTube：勿用 223/119 nameserver-policy — 大陆 DNS 污染 → Meta 等错误 IP；走 fake-ip + 代理远端解析。 */
  function stripGoogleYouTubeDomesticDnsPolicy(config) {
    if (!config.dns) return
    var pol = config.dns['nameserver-policy']
    if (!pol || typeof pol !== 'object' || Array.isArray(pol)) return
    var keys = [
      '+.google.com',
      '+.youtube.com',
      '+.gstatic.com',
      '+.googlevideo.com',
      '+.ytimg.com',
    ]
    var ki
    for (ki = 0; ki < keys.length; ki++) {
      delete pol[keys[ki]]
    }
  }

  /** CURSOR_AUTO：排除 AnyTLS 与 Tuic（流式缓冲 / 双向 h2 易出问题）；空则填非 Tuic 叶子或故障转移/自动选择。 */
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
        if (s.toUpperCase() === 'DIRECT') return false
        return true
      })
      g.proxies = filterOutDnsMasqueradeProxyNames(config, g.proxies)
      if (g.proxies.length === 0) {
        var fb = firstGroupNameMatching(groups, /故障转移/)
        var auto = firstGroupNameMatching(groups, /自动选择/)
        var leaves = pickStreamSafeProxyLeaves(config).filter(function (n) {
          return !/anytls|tuic/i.test(String(n))
        })
        g.proxies = leaves.length ? leaves : [fb, auto].filter(Boolean)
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
    ensureChinaSafeDnsResolver(config)
    ensureDnsFallbackChain(config)
    ensureMicrosoftProbeDns()
    ensureCursorDirectDns()
    stripGoogleYouTubeDomesticDnsPolicy(config)
    config['unified-delay'] = false
    patchUrlTestProbesAwayFromCloudflare(config)
    ensureCursorAutoStreamSafe()
    normalizeCursorStreamNoDirect(config)
    filterMixedRelayFromUrlTestGroups(config)
    filterMixedRelayFromSelectGroups(config)
    pruneMieruMixedRelayProxies(config)
    var matchFallback =
      firstGroupNameMatching(allProxyGroups(config), /自动选择/) ||
      firstGroupNameMatching(allProxyGroups(config), /故障转移/) ||
      p
    patchMatchRuleAwayFromCursorAuto(config, matchFallback)
  }

  var rules = config.rules
  if (!Array.isArray(rules)) {
    config.rules = prepend.slice()
    applyNetTuning()
    return config
  }

  rules = stripOldInjected(rules, prepend)
  rules = filterWcGlobalRules(rules)
  rules = filterDevProcessOverrideRules(rules)
  rules = filterCursorProxyRules(rules)
  rules = filterGoogleFamilyDirectRules(rules)
  rules = filterSubscriptionGoogleYoutubeProxyRules(rules)
  config.rules = prepend.concat(rules)
  applyNetTuning()
  return config
}
