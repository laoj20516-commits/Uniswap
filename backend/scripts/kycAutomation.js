const puppeteer = require('puppeteer');

(async function runKYCAutomation() {
  // 启动浏览器，关闭默认超时限制
  const browser = await puppeteer.launch({ headless: false, timeout: 0 });
  const page = await browser.newPage();

  console.log('Navigating to login page…');
  await page.goto('https://portal.1inch.dev/login', {
    waitUntil: 'networkidle2',
    timeout: 0
  });

  console.log('Filling email for magic link…');
  await page.type('input#email', 'laoj88888888@gmail.com');
  await page.click('button[data-test-id="magiclinkLogin"]');

  // 等待一段时间以便 magic link 发出并登录生效
  await new Promise(resolve => setTimeout(resolve, 10000));

  console.log('跳转到 verification 页面…');
  await page.goto('https://portal.1inch.dev/verification', {
    waitUntil: 'networkidle2',
    timeout: 0
  });

  console.log('等待并填写 KYC 表单…');
  await page.waitForSelector('select[name="issuing_country"]', { timeout: 0 });
  await page.select('select[name="issuing_country"]', 'US');
  await page.click('input[value="Passport"]');

  console.log('KYC 自动化流程完成，请继续后续验证步骤。');

  // 关闭浏览器
  await browser.close();
})().catch(err => {
  console.error('脚本执行出错：', err);
  process.exit(1);
});
