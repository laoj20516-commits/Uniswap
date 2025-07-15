#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// Crowdin Webhook 处理函数
async function handleCrowdinWebhook() {
  console.log('🔄 Crowdin webhook triggered - starting translation sync...');

  try {
    // 1. 备份当前翻译文件
    const backupDir = path.join(__dirname, '../backup/translations');
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(backupDir, `translations-${timestamp}`);
    fs.mkdirSync(backupPath, { recursive: true });

    const translationDir = path.join(__dirname, '../packages/uniswap/src/i18n/locales/translations');
    execSync(`cp -r "${translationDir}"/* "${backupPath}/"`);
    console.log(`✅ Backup created: ${backupPath}`);

    // 2. 下载最新翻译
    console.log('📥 Downloading latest translations from Crowdin...');
    execSync('yarn i18n:download', { stdio: 'inherit' });

    // 3. 检查 JSON 语法
    console.log('🔍 Checking JSON syntax...');
    try {
      execSync('yarn i18n:check', { stdio: 'inherit' });
      console.log('✅ JSON syntax check passed');
    } catch (error) {
      console.log('❌ JSON syntax errors found, attempting auto-fix...');
      execSync('yarn i18n:fix', { stdio: 'inherit' });

      // 再次检查
      try {
        execSync('yarn i18n:check', { stdio: 'inherit' });
        console.log('✅ Auto-fix successful');
      } catch (fixError) {
        console.log('❌ Auto-fix failed, manual intervention required');
        throw fixError;
      }
    }

    // 4. 检查 key 一致性
    console.log('🔑 Checking key consistency...');
    try {
      execSync('yarn i18n:key-diff', { stdio: 'inherit' });
      console.log('✅ Key consistency check passed');
    } catch (error) {
      console.log('❌ Key consistency issues found');
      throw error;
    }

    // 5. 创建 Git 提交
    console.log('📝 Creating Git commit...');
    const commitMessage = `feat(i18n): sync translations from Crowdin - ${timestamp}`;
    execSync('git add packages/uniswap/src/i18n/locales/translations/', { stdio: 'inherit' });
    execSync(`git commit -m "${commitMessage}"`, { stdio: 'inherit' });

    console.log('🎉 Crowdin webhook processing completed successfully!');

    // 6. 可选：推送到远程仓库
    // execSync('git push', { stdio: 'inherit' });

  } catch (error) {
    console.error('❌ Crowdin webhook processing failed:', error.message);

    // 发送通知（可以集成 Slack、钉钉等）
    sendNotification('Crowdin webhook failed', error.message);

    process.exit(1);
  }
}

// 发送通知函数（可扩展）
function sendNotification(title, message) {
  console.log(`📢 Notification: ${title} - ${message}`);
  // 这里可以集成 Slack、钉钉、邮件等通知方式
  // 例如：
  // - Slack webhook
  // - 钉钉机器人
  // - 邮件通知
}

// 验证 webhook 签名（安全考虑）
function verifyWebhookSignature(payload, signature, secret) {
  const crypto = require('crypto');
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');

  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expectedSignature)
  );
}

if (require.main === module) {
  // 如果作为脚本运行，直接处理 webhook
  handleCrowdinWebhook();
}

module.exports = { handleCrowdinWebhook, verifyWebhookSignature };
