const open = require('open');

const portals = [
  {
    name: '1inch',
    url: 'https://portal.1inch.dev/',
    note: '注册并登录后，进入 API Keys 页面创建 Key。',
    autofill: false, // 1inch 需登录，暂不自动填表
  },
  {
    name: '0x',
    url: 'https://dashboard.0x.org/',
    note: '注册并登录后，进入 API Keys 页面创建 Key。',
    autofill: false,
  },
  {
    name: 'OpenOcean',
    url: 'https://openapi.openocean.finance/apply',
    note: '填写表单，提交后等待官方邮件回复。',
    autofill: false,
  },
  {
    name: 'Paraswap',
    url: 'https://developers.paraswap.network/api-keys',
    note: '注册并登录后，申请 API Key。',
    autofill: false,
  },
  {
    name: 'Matcha/0x',
    url: 'https://matcha.xyz/api',
    note: '参考文档，部分功能无需 key。',
    autofill: false,
  },
  {
    name: 'KyberSwap',
    url: 'https://docs.kyberswap.com/developer-guides/api/getting-started',
    note: '部分接口无需 key，需查阅官方文档。',
    autofill: false,
  },
];

console.log('请选择要申请 API Key 的聚合器：');
portals.forEach((p, i) => {
  console.log(`${i + 1}. ${p.name} - ${p.url} (${p.note})`);
});

const idx = process.argv[2] ? parseInt(process.argv[2], 10) - 1 : 0;
if (portals[idx]) {
  open(portals[idx].url);
  console.log(`已为你打开 ${portals[idx].name} 申请页面，请按指引操作。`);
  if (portals[idx].autofill) {
    // 预留 Puppeteer 自动填表扩展点
    // 例如：require('./autofill').run(portals[idx].url, { email: 'your@email.com', ... });
  }
} else {
  console.log('参数无效，请输入 1~' + portals.length + ' 选择聚合器。');
}
