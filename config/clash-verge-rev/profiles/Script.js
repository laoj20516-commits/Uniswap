// 全局扩展脚本（Verge「全局扩展脚本」）：与 profiles/swmqCVqEyh6Z.js 同逻辑，保证只跑全局脚本时也不会把流量送进 GLOBAL
// 解锁：YouTube 美国叶子 → ytPol；api.bilibili.com→twPol；其余 *.bilibili.com DIRECT；港澳台 bilibili.tv / bstar / gamer twPol。
// 有订阅时默认 p：♻️自动选择（Cursor/npm/测速等非账号敏感）；WalletConnect/Azure 等 wcPol。usExitPol：有「自动选择」组时优先走池（避免单叶 🇺🇸29 等 AnyTLS 全挂）；否则 pickUsLeaf→gaStack+ttStack+msAuthStack+Disney+TikTok+tiktokv.us 同出口。要固定美叶可把下面 ytUsPol 改回 pickUsLeaf 优先。
// 时区：见 tools/align-windows-timezone.ps1；走「以 IP 为准」闭环时可不改 Windows 时区。
// DNS：国内模板下「仅 fallback」在 nameserver 全不可达时仍会 all DNS requests failed（doh.pub/223.6.6.6 等超时）；故前置 1.1.1.1/8.8.8.8 DoH（前两格已是境外则跳过）+ 仍补 dns.fallback；已有 fallback-filter 不覆盖。
// 同步：`yarn sync:clash-verge-rev` → Verge `profiles`；刷新订阅。api2 等直连 AWS 超时则保持规则走 p；Chat/Agent 仍报代理缓冲：先**完全退出 Verge**，`yarn patch:verge-cursor-bypass`，再开 Verge → 重启 Cursor。
// 169.254.169.254：Azure IMDS，仅云主机内可达；本机 azmcp 等走订阅里 169.254/16→DIRECT 会反复 connectex unreachable。prepend 首条 REJECT 快速失败；若在 Azure VM + TUN 且需 IMDS，请删该条或把订阅中更宽规则置后。
// Verge「解锁测试 → YouTube Premium」：客户端请求的是 /premium 并解析 HTML；遇欧盟 Cookie 同意页、超时或 CVR 侧检测与内核/重定向变化时会显示「测试失败」，与「www.youtube.com 已走 ytPol」可并存——以浏览器能否开 Premium 为准（讨论见 clash-verge-rev#6204）。

/** Mihomo 脚本里 proxy-groups 通常为数组；若被序列化成对象则转为数组再匹配 */
function allProxyGroups(config) {
  var raw = config && config['proxy-groups'];
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    var out = [];
    var k, g;
    for (k in raw) {
      if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
      g = raw[k];
      if (!g || typeof g !== 'object') continue;
      if (!g.name) out.push(Object.assign({}, g, { name: k }));
      else out.push(g);
    }
    return out;
  }
  return [];
}

function groupByName(list, name) {
  var i;
  for (i = 0; i < list.length; i++) {
    if (list[i] && list[i].name === name) return list[i];
  }
  return null;
}

/** Verge 合并时可能把 UNLOCK_* 的 proxies 清空为 []，仍占位会导致规则指到空组 → 日志 doesn't match any rule / dial DIRECT */
function groupUsable(list, name) {
  var g = groupByName(list, name);
  if (!g || !Array.isArray(g.proxies) || g.proxies.length === 0) return null;
  return g;
}

/** 订阅里组名常带 emoji/变体选择符，与 JS 字面量「♻️自动选择」逐字比较会失败 → 用正则匹配并返回 YAML 里的真实 name */
function firstGroupNameMatching(list, re) {
  if (!Array.isArray(list)) return null;
  var i, g, nm, pl;
  for (i = 0; i < list.length; i++) {
    g = list[i];
    if (!g) continue;
    nm = g.name != null ? String(g.name) : '';
    if (!nm || !re.test(nm)) continue;
    pl = g.proxies;
    if (!Array.isArray(pl) || pl.length === 0) continue;
    return nm;
  }
  return null;
}

/** 机场主 url-test 池（候选节点最多），作 tw/yt 最后兜底；排除 CURSOR/ChatGPT 等小池 */
function pickLargestUrlTestPolicy(config) {
  var list = allProxyGroups(config);
  var best = null;
  var bestLen = 0;
  var i, g, pl, nm;
  for (i = 0; i < list.length; i++) {
    g = list[i];
    if (!g || g.type !== 'url-test') continue;
    nm = g.name != null ? String(g.name) : '';
    if (!nm || /CURSOR_AUTO|ChatGPT|GPT|OpenAI|DELAY|延迟条|测速条/i.test(nm)) continue;
    pl = g.proxies;
    if (!Array.isArray(pl) || !pl.length) continue;
    if (pl.length > bestLen) {
      bestLen = pl.length;
      best = nm;
    }
  }
  return best;
}

/** 港澳台站点要稳定台出口；♻️自动选择按全球延迟常选美/日。若订阅含 4/5 台湾叶子节点，规则可直接写出站名。 */
function pickTaiwanLeafProxy(config) {
  var proxies = config && config.proxies;
  if (!Array.isArray(proxies)) return null;
  var prefer = ['5台湾-联通/移动(AnyTLS)', '4台湾-联通优化(AnyTLS)'];
  var i, j, p;
  for (j = 0; j < prefer.length; j++) {
    for (i = 0; i < proxies.length; i++) {
      p = proxies[i];
      if (p && p.name === prefer[j]) return prefer[j];
    }
  }
  for (i = 0; i < proxies.length; i++) {
    p = proxies[i];
    if (!p || p.name == null) continue;
    if (/^[45]台湾-/.test(String(p.name))) return String(p.name);
  }
  return null;
}

/** YouTube Premium 探针：稳定美国 AnyTLS 叶子；须把 youtubei 写在 DOMAIN-SUFFIX,googleapis.com 之前。 */
function pickUsLeafProxy(config) {
  var proxies = config && config.proxies;
  if (!Array.isArray(proxies)) return null;
  /** 29 易 4430 i/o timeout 时仍被优先会拖死整段 gaStack；其余美叶先试 */
  var prefer = [
    '🇺🇸12美国旧金山-全网优化(AnyTLS)',
    '🇺🇸11美国西集群-全网优化(AnyTLS)',
    '🇺🇸39美国华盛顿-全网优化(AnyTLS)',
    '44美国维加斯-全网优化(AnyTLS)',
    '🇺🇸29美国旧金山-全网优化(AnyTLS)',
  ];
  var i, j, p;
  for (j = 0; j < prefer.length; j++) {
    for (i = 0; i < proxies.length; i++) {
      p = proxies[i];
      if (p && p.name === prefer[j]) return prefer[j];
    }
  }
  for (i = 0; i < proxies.length; i++) {
    p = proxies[i];
    if (!p || p.name == null) continue;
    var s = String(p.name);
    if (/🇺🇸[^\n]*美国[^\n]*AnyTLS/.test(s)) return s;
    if (/^\d+美国[^\n]*AnyTLS/.test(s)) return s;
  }
  return null;
}

/** 巴哈姆特 / 哔哩港澳台：UNLOCK_TW_HK → 台湾叶子（若有）→ 自动选择池 → 故障转移 → 主入口组名（模糊） */
function pickTwHkPolicy(config, fallbackP) {
  var list = allProxyGroups(config);
  if (!list.length) return fallbackP;
  var g = groupUsable(list, 'UNLOCK_TW_HK');
  if (g) return g.name;
  var twLeaf = pickTaiwanLeafProxy(config);
  if (twLeaf) return twLeaf;
  var nm = firstGroupNameMatching(list, /自动选择/);
  if (nm) return nm;
  nm = firstGroupNameMatching(list, /故障转移/);
  if (nm) return nm;
  nm = firstGroupNameMatching(list, /狗狗加速/);
  if (nm) return nm;
  nm = pickLargestUrlTestPolicy(config);
  if (nm) return nm;
  return fallbackP;
}

/** YouTube / Premium：UNLOCK_YTPremium → 自动选择 → 故障转移 → 主入口（模糊） */
function pickYtPremiumPolicy(config, fallbackP) {
  var list = allProxyGroups(config);
  if (!list.length) return fallbackP;
  var g = groupUsable(list, 'UNLOCK_YTPremium');
  if (g) return g.name;
  var nm = firstGroupNameMatching(list, /自动选择/);
  if (nm) return nm;
  nm = firstGroupNameMatching(list, /故障转移/);
  if (nm) return nm;
  nm = firstGroupNameMatching(list, /狗狗加速/);
  if (nm) return nm;
  nm = pickLargestUrlTestPolicy(config);
  if (nm) return nm;
  return fallbackP;
}

function pickAutoPolicy(config) {
  var list = allProxyGroups(config);
  var g;
  var i;

  g = groupByName(list, '♻️自动选择');
  if (g) return g.name;
  var fuzzyLb = firstGroupNameMatching(list, /自动选择/);
  if (fuzzyLb) return fuzzyLb;

  g = groupByName(list, '🔯故障转移');
  if (g) return g.name;
  var fuzzyFb = firstGroupNameMatching(list, /故障转移/);
  if (fuzzyFb) return fuzzyFb;

  for (i = 0; i < list.length; i++) {
    g = list[i];
    if (g && g.type === 'fallback' && g.name && /故障|fail|备用|转移/i.test(g.name)) return g.name;
  }

  var anyUrlTest = null;
  for (i = 0; i < list.length; i++) {
    g = list[i];
    if (!g || g.type !== 'url-test' || !g.name) continue;
    if (/ChatGPT|GPT|OpenAI/i.test(g.name)) continue;
    if (/自动|Auto|latency|延迟|测速|url-test|LB|负载/i.test(g.name)) return g.name;
    if (!anyUrlTest) anyUrlTest = g.name;
  }
  if (anyUrlTest) return anyUrlTest;

  g = groupByName(list, '狗狗加速.com');
  if (g) return g.name;
  var fuzzyDog = firstGroupNameMatching(list, /狗狗加速/);
  if (fuzzyDog) return fuzzyDog;

  g = groupByName(list, 'CURSOR_AUTO');
  if (g) return g.name;

  return 'GLOBAL';
}

/** Cursor 流式/双向流：叶子节点名含 AnyTLS 或 Tuic 时常不稳定；从 proxies 列表挑一批其它类型作兜底。 */
function pickStreamSafeProxyLeaves(config) {
  var proxies = config && config.proxies;
  if (!Array.isArray(proxies)) return [];
  var out = [];
  var i, px;
  for (i = 0; i < proxies.length; i++) {
    px = proxies[i];
    if (!px || px.name == null) continue;
    var s = String(px.name);
    if (/anytls|tuic/i.test(s)) continue;
    out.push(s);
    if (out.length >= 16) break;
  }
  return out;
}

function ruleKey(line) {
  var parts = String(line).split(',');
  if (parts.length < 2) return String(line);
  return parts[0] + ',' + parts[1];
}

function stripOldInjected(rules, prepend) {
  if (!Array.isArray(rules) || !prepend.length) return rules;
  var i = 0;
  while (i < rules.length && i < prepend.length) {
    if (typeof rules[i] !== 'string') break;
    if (ruleKey(rules[i]) !== ruleKey(prepend[i])) break;
    i++;
  }
  return i > 0 ? rules.slice(i) : rules;
}

/** 去掉订阅里把 WC/Reown 指到 GLOBAL 的冲突行（仅处理字符串规则；RULE-SET 等对象项保留） */
function filterWcGlobalRules(rules) {
  if (!Array.isArray(rules)) return [];
  return rules.filter(function (line) {
    if (typeof line !== 'string') return true;
    var t = line.trim();
    var parts = t.split(',');
    var pol = parts.length ? parts[parts.length - 1].trim().toUpperCase() : '';
    if (pol !== 'GLOBAL') return true;
    if (
      /walletconnect|reown|relay\.wallet|verify\.walletconnect|wc-relay|pulse\.walletconnect|registry\.npmjs|npmjs\.org|applicationinsights\.azure\.com/i.test(
        t,
      )
    )
      return false;
    return true;
  });
}

/** 订阅里出现国内公共 DNS（含 DoH 域名），用于判断是否补 dns.fallback */
function dnsListHasChinesePublicDns(arr) {
  if (!Array.isArray(arr)) return false;
  return /223\.5\.5\.5|223\.6\.6\.6|alidns|doh\.pub|dot\.pub|114\.114/i.test(arr.join('\n'));
}

/** Mihomo 运行时 fallback：直连 TLS/DoH，勿加 #PROXY（避免与 proxy-server-nameserver 循环）。 */
var DNS_FALLBACK_DEFAULT_ENTRIES = [
  'tls://1.1.1.1#skip-cert-verify=true',
  'tls://8.8.8.8#skip-cert-verify=true',
  'https://1.1.1.1/dns-query#skip-cert-verify=true',
];

/** 含国内 DNS 模板时保证存在 dns.fallback 并含境外直连项；订阅已有项保留且去重追加。fallback-filter 仅在为 null/非对象时写最小默认。 */
function ensureDnsFallbackChain(config) {
  if (!config || !config.dns) return;
  var dns = config.dns;
  if (dns.enable === false) return;
  var ns = dns.nameserver;
  var ps = dns['proxy-server-nameserver'];
  if (!Array.isArray(ns) || ns.length === 0) return;
  if (!dnsListHasChinesePublicDns(ns) && !dnsListHasChinesePublicDns(ps)) return;

  var fb = dns.fallback;
  if (!Array.isArray(fb)) dns.fallback = fb = [];

  var i, entry;
  for (i = 0; i < DNS_FALLBACK_DEFAULT_ENTRIES.length; i++) {
    entry = DNS_FALLBACK_DEFAULT_ENTRIES[i];
    if (fb.indexOf(entry) === -1) fb.push(entry);
  }

  var ff = dns['fallback-filter'];
  if (ff == null || typeof ff !== 'object' || Array.isArray(ff)) {
    dns['fallback-filter'] = { geoip: true, 'geoip-code': 'CN' };
  }
}

/** 主 nameserver 前两格已是常见境外 DoH/TLS → 不再前置 */
function dnsNameserverFirstTwoLookGlobal(nameserver) {
  if (!Array.isArray(nameserver) || nameserver.length === 0) return false;
  var n = Math.min(2, nameserver.length);
  var i, s;
  for (i = 0; i < n; i++) {
    s = String(nameserver[i]);
    if (/1\.1\.1\.1|one\.one\.one|8\.8\.8\.8|8\.8\.4\.4|cloudflare-dns\.com|dns\.google|quad9|getdns/i.test(s)) return true;
  }
  return false;
}

var DNS_GLOBAL_BOOTSTRAP = [
  'https://1.1.1.1/dns-query#skip-cert-verify=true',
  'https://8.8.8.8/dns-query#skip-cert-verify=true',
];

/** 对含 223/alidns/doh.pub 等的 nameserver / proxy-server-nameserver 前置可达 DoH，幂等 */
function prependGlobalDnsWhenChineseTemplate(config) {
  if (!config.dns) return;
  var dns = config.dns;
  var prefix = DNS_GLOBAL_BOOTSTRAP;
  function alreadyPrefixed(arr) {
    if (!Array.isArray(arr) || arr.length < prefix.length) return false;
    var i;
    for (i = 0; i < prefix.length; i++) {
      if (String(arr[i]) !== prefix[i]) return false;
    }
    return true;
  }
  function mergeIn(arr) {
    if (!Array.isArray(arr)) return;
    if (!dnsListHasChinesePublicDns(arr)) return;
    if (dnsNameserverFirstTwoLookGlobal(arr)) return;
    if (alreadyPrefixed(arr)) return;
    var rest = arr.filter(function (x) {
      return prefix.indexOf(String(x)) === -1;
    });
    arr.length = 0;
    var p;
    for (p = 0; p < prefix.length; p++) arr.push(prefix[p]);
    for (p = 0; p < rest.length; p++) arr.push(rest[p]);
  }
  mergeIn(dns.nameserver);
  mergeIn(dns['proxy-server-nameserver']);
}

function main(config, profileName) {
  if (!config) return config;

  /** 连接页里「哔哩哔哩港澳台」测失败时复制的一条 host；勿填 bilibili.com / *.bilibili.com；留空则仅用静态 bstar/biliintl 补集 */
  var USER_EXPORT_BILI_INTL_HOST = '';

  if (Array.isArray(config['proxy-groups'])) {
    config['proxy-groups'] = config['proxy-groups'].filter(function (g) {
      if (!g || !g.name) return true;
      if (/^UNLOCK_/i.test(g.name) && (!Array.isArray(g.proxies) || g.proxies.length === 0)) return false;
      return true;
    });
  }

  var list = allProxyGroups(config);
  var p = pickAutoPolicy(config);
  if (p === 'GLOBAL') {
    var gl0 = allProxyGroups(config);
    var fb0 = firstGroupNameMatching(gl0, /故障转移/);
    var lb0 = firstGroupNameMatching(gl0, /自动选择/);
    var dg0 = firstGroupNameMatching(gl0, /狗狗加速/);
    if (lb0) p = lb0;
    else if (fb0) p = fb0;
    else if (dg0) p = dg0;
    else if (groupByName(gl0, 'CURSOR_AUTO')) p = 'CURSOR_AUTO';
  }
  if (p === 'GLOBAL') {
    p = 'CURSOR_AUTO';
  }

  var ytPol = pickYtPremiumPolicy(config, p);
  var ytUsPol = firstGroupNameMatching(list, /自动选择/) || pickUsLeafProxy(config) || ytPol;
  var twPol = pickTwHkPolicy(config, p);
  var glWc = allProxyGroups(config);
  var wcPol =
    firstGroupNameMatching(glWc, /自动选择/) ||
    firstGroupNameMatching(glWc, /故障转移/) ||
    firstGroupNameMatching(glWc, /狗狗加速/) ||
    p;
  // Cursor 专线：优先 CURSOR_AUTO（脚本会排除 AnyTLS + Tuic）；勿再把裸 Tuic 组绑在规则上。
  var cursorPol =
    groupUsable(glWc, 'CURSOR_AUTO') ? 'CURSOR_AUTO' :
    firstGroupNameMatching(glWc, /cursor_auto/i) ||
    firstGroupNameMatching(glWc, /cursor/i) ||
    firstGroupNameMatching(glWc, /故障转移/) ||
    firstGroupNameMatching(glWc, /自动选择/) ||
    p;

  var usExitPol = ytUsPol;
  var gaStack = usExitPol;
  var ttStack = usExitPol;
  var msAuthStack = usExitPol;

  var prepend = [
    'IP-CIDR,169.254.169.254/32,REJECT',
    'DOMAIN,relay.walletconnect.org,' + wcPol,
    'DOMAIN-KEYWORD,walletconnect,' + wcPol,
    'DOMAIN-SUFFIX,walletconnect.org,' + wcPol,
    'DOMAIN-SUFFIX,walletconnect.com,' + wcPol,
    'DOMAIN-SUFFIX,reown.com,' + wcPol,
    'DOMAIN-SUFFIX,applicationinsights.azure.com,' + wcPol,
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
    'DOMAIN-SUFFIX,claude.ai,' + gaStack,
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
    'DOMAIN-SUFFIX,cursor.com,' + cursorPol,
    'DOMAIN-SUFFIX,status.cursor.com,' + cursorPol,
    'DOMAIN-SUFFIX,coingecko.com,' + p,
    'DOMAIN-SUFFIX,www.coingecko.com,' + p,
    'DOMAIN-SUFFIX,registry.npmjs.org,' + p,
    'DOMAIN-SUFFIX,npmjs.org,' + p,
    'DOMAIN-SUFFIX,msftconnecttest.com,' + p,
    'DOMAIN-SUFFIX,msftncsi.com,' + p,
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
    // Cursor：显式 DOMAIN 须先于 DOMAIN-SUFFIX,cursor.sh 与 PROCESS-NAME,cursor.exe。
    // 单独走 cursorPol（优先 Tuic/故障转移，排除 AnyTLS 的自动选择抖动）。
    // 若你方「仅直连可用、代理反而断 Chat」，可将下列逐条改回 DIRECT。
    'DOMAIN,api2.cursor.sh,' + cursorPol,
    'DOMAIN,api3.cursor.sh,' + cursorPol,
    'DOMAIN,api4.cursor.sh,' + cursorPol,
    'DOMAIN,agent.api5.cursor.sh,' + cursorPol,
    'DOMAIN,prod.authentication.cursor.sh,' + cursorPol,
    'DOMAIN,authenticator.cursor.sh,' + cursorPol,
    'DOMAIN,repo42.cursor.sh,' + cursorPol,
    'DOMAIN,downloads.cursor.com,' + cursorPol,
    'DOMAIN,cursor-cdn.com,' + cursorPol,
    'DOMAIN,marketplace.cursorapi.com,' + cursorPol,
    'DOMAIN,knowledge-mcp.global.api.aws,' + cursorPol,
    'DOMAIN-SUFFIX,cursorapi.com,' + cursorPol,
    'DOMAIN-SUFFIX,cursor.sh,' + cursorPol,
    'PROCESS-NAME,cursor.exe,' + p,
    'PROCESS-NAME,Cursor.exe,' + p,
    'PROCESS-NAME,cursor,' + p,
    'PROCESS-NAME,anvil.exe,' + p,
    // Edge/WebView / 体验遥测：Office/Edge 与 activity.windows.com 走 msAuthStack（部分网络直连超时）
    'DOMAIN,substrate.office.com,' + msAuthStack,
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
  ];

  ;(function appendExportBiliIntlHost() {
    var raw = typeof USER_EXPORT_BILI_INTL_HOST === 'string' ? USER_EXPORT_BILI_INTL_HOST.trim() : '';
    if (!raw) return;
    var ux = raw.replace(/^https?:\/\//i, '').split('/')[0].split(':')[0].toLowerCase().replace(/\.$/, '');
    if (!ux || ux === 'bilibili.com' || ux.endsWith('.bilibili.com')) return;
    if (!/^[a-z0-9][a-z0-9.-]*$/i.test(ux)) return;
    var ins = -1;
    var bi;
    for (bi = 0; bi < prepend.length; bi++) {
      if (/^DOMAIN-SUFFIX,bilibili\.com,DIRECT/i.test(String(prepend[bi]))) {
        ins = bi + 1;
        break;
      }
    }
    if (ins < 0) return;
    var fq = 'DOMAIN,' + ux + ',' + twPol;
    for (bi = 0; bi < prepend.length; bi++) {
      if (ruleKey(prepend[bi]) === ruleKey(fq)) return;
    }
    prepend.splice(ins, 0, fq);
  })();

  /** Windows 关内核 IPv6 时，MS IPv6 探测域名易「无 A 记录」→ 日志 dns resolve failed；补 fake-ip-filter；msft 连接性探测仍走 system。activity.windows.com 已走代理，不再强制 system DNS */
  function ensureMicrosoftProbeDns() {
    if (!config.dns) config.dns = {};
    var f = config.dns['fake-ip-filter'];
    if (!Array.isArray(f)) config.dns['fake-ip-filter'] = f = [];
    ['ipv6.msftconnecttest.com', '*.ipv6.microsoft.com', 'ipv6.msftncsi.com'].forEach(function (x) {
      if (f.indexOf(x) === -1) f.push(x);
    });
    var pol = config.dns['nameserver-policy'];
    if (!pol || typeof pol !== 'object' || Array.isArray(pol)) pol = {};
    config.dns['nameserver-policy'] = pol;
    if (!pol['+.msftconnecttest.com']) pol['+.msftconnecttest.com'] = ['system'];
    if (!pol['+.msftncsi.com']) pol['+.msftncsi.com'] = ['system'];
  }

  /** Cloudflare 探测改 gstatic；含 fallback（🔯故障转移）对叶子测速，否则仍打 cp.cloudflare。 */
  function patchUrlTestProbesAwayFromCloudflare() {
    function cfProbe(u) {
      return /cloudflare\.com\/generate|cp\.cloudflare/i.test(String(u || ''));
    }
    function swapProbeUrl(obj) {
      if (!obj || obj.url == null) return;
      if (!cfProbe(obj.url)) return;
      obj.url = 'https://www.gstatic.com/generate_204';
      if (!obj.timeout || obj.timeout < 10000) obj.timeout = 10000;
    }
    var groups = config['proxy-groups'];
    if (Array.isArray(groups)) {
      var i, g;
      for (i = 0; i < groups.length; i++) {
        g = groups[i];
        if (!g || !g.url) continue;
        if (g.type !== 'url-test' && g.type !== 'fallback' && g.type !== 'load-balance') continue;
        swapProbeUrl(g);
      }
    }
    var pvp = config['proxy-providers'];
    if (pvp && typeof pvp === 'object' && !Array.isArray(pvp)) {
      var k, pv, hc;
      for (k in pvp) {
        if (!Object.prototype.hasOwnProperty.call(pvp, k)) continue;
        pv = pvp[k];
        hc = pv && pv['health-check'];
        if (!hc || typeof hc !== 'object') continue;
        swapProbeUrl(hc);
      }
    }
  }

  /** CURSOR_AUTO：排除 AnyTLS 与 Tuic（流式缓冲 / 双向 h2 易出问题）；空则填非 Tuic 叶子或故障转移/自动选择。 */
  function ensureCursorAutoStreamSafe() {
    var groups = config['proxy-groups'];
    if (!Array.isArray(groups)) return;
    var i, g;
    for (i = 0; i < groups.length; i++) {
      g = groups[i];
      if (!g || g.name !== 'CURSOR_AUTO' || !Array.isArray(g.proxies)) continue;
      g.proxies = g.proxies.filter(function (name) {
        var s = String(name);
        if (/anytls|tuic/i.test(s)) return false;
        return true;
      });
      if (g.proxies.length === 0) {
        var fb = firstGroupNameMatching(groups, /故障转移/);
        var auto = firstGroupNameMatching(groups, /自动选择/);
        var leaves = pickStreamSafeProxyLeaves(config);
        g.proxies = leaves.length ? leaves : [fb, auto, 'DIRECT'].filter(Boolean);
      }
      g.url = 'https://www.gstatic.com/generate_204';
      if (!g.timeout || g.timeout < 10000) g.timeout = 10000;
      if (g.tolerance === undefined || g.tolerance === null) g.tolerance = 80;
      break;
    }
  }

  function applyNetTuning() {
    var ec = config['external-controller'];
    if (ec === '' || ec == null) {
      config['external-controller'] = '127.0.0.1:9097';
    }
    config.ipv6 = false;
    if (!config.sniffer) {
      config.sniffer = {
        enable: true,
        'force-dns-mapping': true,
        'parse-pure-ip': true,
        'override-destination': true,
        sniff: {
          TLS: { ports: [443, 8443] },
          HTTP: { ports: [80, 8080, 8081, 8082, 8083, 8084, 8085, 8086, 8087, 8088, 8089, 8090, 8880] },
        },
      };
    } else {
      config.sniffer.enable = true;
      config.sniffer['force-dns-mapping'] = true;
      config.sniffer['parse-pure-ip'] = true;
      config.sniffer['override-destination'] = true;
    }
    prependGlobalDnsWhenChineseTemplate(config);
    ensureDnsFallbackChain(config);
    ensureMicrosoftProbeDns();
    patchUrlTestProbesAwayFromCloudflare();
    ensureCursorAutoStreamSafe();
  }

  var rules = config.rules;
  if (!Array.isArray(rules)) {
    config.rules = prepend.slice();
    applyNetTuning();
    return config;
  }

  rules = stripOldInjected(rules, prepend);
  rules = filterWcGlobalRules(rules);
  config.rules = prepend.concat(rules);
  applyNetTuning();
  return config;
}
