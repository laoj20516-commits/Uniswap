# tokenlist.json 可执行操作指南

## 📋 文件信息

- **文件路径**: `server/src/web/tokenlist.json`
- **文件大小**: ~3.6 MB
- **行数**: 107,514 行
- **最后修改**: 2025-12-18
- **格式**: JSON（Token List 格式）

---

## 🎯 可以执行的操作

### 1. ✅ 验证文件格式

#### 验证是否符合 JSON Schema

```bash
# 使用 Node.js 验证
node -e "
const fs = require('fs');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const schema = require('./packages/token-lists/src/tokenlist.schema.json');

const ajv = new Ajv({ allErrors: true, verbose: true });
addFormats(ajv);
const validate = ajv.compile(schema);

const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
const valid = validate(data);

if (valid) {
  console.log('✅ tokenlist.json 符合 Schema 规范');
} else {
  console.error('❌ 验证失败:');
  console.error(JSON.stringify(validate.errors, null, 2));
}
"
```

#### 验证 JSON 格式

```bash
# 使用 jq 验证（如果安装了）
jq empty server/src/web/tokenlist.json && echo "✅ JSON 格式正确" || echo "❌ JSON 格式错误"

# 或使用 Node.js
node -e "JSON.parse(require('fs').readFileSync('server/src/web/tokenlist.json', 'utf-8')); console.log('✅ JSON 格式正确');"
```

---

### 2. 📊 分析文件内容

#### 统计代币数量

```bash
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
console.log('代币总数:', data.tokens ? data.tokens.length : 0);
"
```

#### 按链统计代币分布

```bash
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
const chains = {};
if (data.tokens) {
  data.tokens.forEach(t => {
    const chain = t.chainId || 'unknown';
    chains[chain] = (chains[chain] || 0) + 1;
  });
  console.log('按链分布:');
  Object.entries(chains).sort((a, b) => b[1] - a[1]).forEach(([chain, count]) => {
    console.log(\`  Chain \${chain}: \${count} tokens\`);
  });
}
"
```

#### 查找特定代币

```bash
# 查找 USDC
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
const usdc = data.tokens?.find(t => t.symbol === 'USDC' && t.chainId === 1);
if (usdc) {
  console.log('找到 USDC:');
  console.log(JSON.stringify(usdc, null, 2));
} else {
  console.log('未找到 USDC');
}
"
```

---

### 3. 🔍 数据质量检查

#### 检查必需字段

```bash
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
const required = ['chainId', 'address', 'name', 'symbol', 'decimals'];
const missing = [];
if (data.tokens) {
  data.tokens.forEach((token, index) => {
    required.forEach(field => {
      if (!token[field]) {
        missing.push({ index, field, symbol: token.symbol });
      }
    });
  });
}
if (missing.length > 0) {
  console.log('❌ 发现缺失字段:');
  console.log(JSON.stringify(missing.slice(0, 10), null, 2));
} else {
  console.log('✅ 所有代币都有必需字段');
}
"
```

#### 检查重复代币

```bash
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
const seen = new Map();
const duplicates = [];
if (data.tokens) {
  data.tokens.forEach((token, index) => {
    const key = \`\${token.chainId}-\${token.address?.toLowerCase()}\`;
    if (seen.has(key)) {
      duplicates.push({ index, key, symbol: token.symbol, previous: seen.get(key) });
    } else {
      seen.set(key, index);
    }
  });
}
if (duplicates.length > 0) {
  console.log('⚠️  发现重复代币:');
  console.log(JSON.stringify(duplicates.slice(0, 10), null, 2));
} else {
  console.log('✅ 没有重复代币');
}
"
```

---

### 4. 🔄 更新文件

#### 更新版本号

```bash
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
data.version.patch += 1;
data.timestamp = new Date().toISOString();
fs.writeFileSync('server/src/web/tokenlist.json', JSON.stringify(data, null, 2));
console.log('✅ 版本已更新:', JSON.stringify(data.version));
"
```

#### 添加新代币

```bash
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
const newToken = {
  chainId: 1,
  address: '0x...',
  name: 'New Token',
  symbol: 'NEW',
  decimals: 18,
  logoURI: 'https://...'
};
data.tokens.push(newToken);
data.version.minor += 1;
data.timestamp = new Date().toISOString();
fs.writeFileSync('server/src/web/tokenlist.json', JSON.stringify(data, null, 2));
console.log('✅ 新代币已添加');
"
```

---

### 5. 🗜️ 优化文件

#### 压缩 JSON（移除空格）

```bash
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
fs.writeFileSync('server/src/web/tokenlist.min.json', JSON.stringify(data));
console.log('✅ 已生成压缩版本: tokenlist.min.json');
"
```

#### 移除不必要的字段

```bash
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
// 只保留必需字段
if (data.tokens) {
  data.tokens = data.tokens.map(t => ({
    chainId: t.chainId,
    address: t.address,
    name: t.name,
    symbol: t.symbol,
    decimals: t.decimals,
    logoURI: t.logoURI
  }));
}
fs.writeFileSync('server/src/web/tokenlist.clean.json', JSON.stringify(data, null, 2));
console.log('✅ 已生成清理版本: tokenlist.clean.json');
"
```

---

### 6. 📤 导出和转换

#### 导出为 CSV

```bash
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
const csv = ['chainId,address,name,symbol,decimals,logoURI'];
if (data.tokens) {
  data.tokens.forEach(t => {
    csv.push(\`\${t.chainId},\${t.address},\${t.name},\${t.symbol},\${t.decimals},\${t.logoURI || ''}\`);
  });
}
fs.writeFileSync('server/src/web/tokenlist.csv', csv.join('\\n'));
console.log('✅ 已导出为 CSV: tokenlist.csv');
"
```

#### 按链分割文件

```bash
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
const byChain = {};
if (data.tokens) {
  data.tokens.forEach(t => {
    const chain = t.chainId || 'unknown';
    if (!byChain[chain]) {
      byChain[chain] = { ...data, tokens: [] };
    }
    byChain[chain].tokens.push(t);
  });
}
Object.entries(byChain).forEach(([chain, list]) => {
  fs.writeFileSync(\`server/src/web/tokenlist.chain\${chain}.json\`, JSON.stringify(list, null, 2));
  console.log(\`✅ Chain \${chain}: \${list.tokens.length} tokens\`);
});
"
```

---

### 7. 🔧 修复和清理

#### 修复地址格式（checksum）

```bash
node -e "
const fs = require('fs');
const { getAddress } = require('@ethersproject/address');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
if (data.tokens) {
  data.tokens.forEach(t => {
    if (t.address && t.address.startsWith('0x')) {
      try {
        t.address = getAddress(t.address);
      } catch (e) {
        console.warn('Invalid address:', t.address);
      }
    }
  });
}
fs.writeFileSync('server/src/web/tokenlist.json', JSON.stringify(data, null, 2));
console.log('✅ 地址格式已修复');
"
```

#### 移除无效代币

```bash
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
const required = ['chainId', 'address', 'name', 'symbol', 'decimals'];
if (data.tokens) {
  const before = data.tokens.length;
  data.tokens = data.tokens.filter(t => {
    return required.every(field => t[field] !== undefined && t[field] !== null);
  });
  const after = data.tokens.length;
  data.version.major += 1;
  data.timestamp = new Date().toISOString();
  fs.writeFileSync('server/src/web/tokenlist.json', JSON.stringify(data, null, 2));
  console.log(\`✅ 已移除 \${before - after} 个无效代币\`);
}
"
```

---

### 8. 📈 生成统计报告

```bash
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
const report = {
  name: data.name,
  version: data.version,
  timestamp: data.timestamp,
  totalTokens: data.tokens?.length || 0,
  chains: {},
  tokensWithLogo: 0,
  tokensWithoutLogo: 0
};
if (data.tokens) {
  data.tokens.forEach(t => {
    const chain = t.chainId || 'unknown';
    report.chains[chain] = (report.chains[chain] || 0) + 1;
    if (t.logoURI) {
      report.tokensWithLogo++;
    } else {
      report.tokensWithoutLogo++;
    }
  });
}
console.log(JSON.stringify(report, null, 2));
fs.writeFileSync('server/src/web/tokenlist-report.json', JSON.stringify(report, null, 2));
console.log('✅ 统计报告已生成: tokenlist-report.json');
"
```

---

### 9. 🔄 与 localTokens.json 对比

```bash
node -e "
const fs = require('fs');
const tokenlist = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
const localTokens = JSON.parse(fs.readFileSync('server/src/web/localTokens.json', 'utf-8'));
const tokenlistSet = new Set();
const localTokensSet = new Set();
if (tokenlist.tokens) {
  tokenlist.tokens.forEach(t => {
    tokenlistSet.add(\`\${t.chainId}-\${t.address?.toLowerCase()}\`);
  });
}
if (Array.isArray(localTokens)) {
  localTokens.forEach(t => {
    localTokensSet.add(\`\${t.chainId || t.chain}-\${t.address?.toLowerCase()}\`);
  });
}
const onlyInTokenlist = [...tokenlistSet].filter(k => !localTokensSet.has(k));
const onlyInLocalTokens = [...localTokensSet].filter(k => !tokenlistSet.has(k));
console.log('tokenlist.json 独有:', onlyInTokenlist.length);
console.log('localTokens.json 独有:', onlyInLocalTokens.length);
console.log('共同:', tokenlistSet.size - onlyInTokenlist.length);
"
```

---

### 10. 🚀 实际使用场景

#### 在代码中使用

```typescript
// server/src/graphql/services/localDataService.ts
import fs from 'fs';
import path from 'path';

const TOKENLIST_PATH = path.join(__dirname, '../../web/tokenlist.json');

function getTokensFromTokenList(): any[] {
  const content = fs.readFileSync(TOKENLIST_PATH, 'utf-8');
  const data = JSON.parse(content);
  return data.tokens || [];
}
```

#### 验证文件完整性

```bash
# 创建验证脚本
cat > scripts/validate-tokenlist.js << 'EOF'
const fs = require('fs');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const schema = require('../packages/token-lists/src/tokenlist.schema.json');

const ajv = new Ajv({ allErrors: true, verbose: true });
addFormats(ajv);
const validate = ajv.compile(schema);

const data = JSON.parse(fs.readFileSync('server/src/web/tokenlist.json', 'utf-8'));
const valid = validate(data);

if (valid) {
  console.log('✅ tokenlist.json 验证通过');
  process.exit(0);
} else {
  console.error('❌ 验证失败:');
  console.error(JSON.stringify(validate.errors, null, 2));
  process.exit(1);
}
EOF

node scripts/validate-tokenlist.js
```

---

## 📝 建议的操作流程

### 日常维护

1. **验证文件格式** → 确保符合 Schema
2. **检查数据质量** → 查找缺失字段和重复项
3. **更新版本号** → 如果有更改
4. **生成统计报告** → 了解文件状态

### 添加新代币

1. **验证新代币格式** → 确保符合规范
2. **检查是否重复** → 避免重复添加
3. **添加到 tokens 数组** → 更新文件
4. **更新版本号** → minor + 1
5. **更新时间戳** → 当前时间

### 优化文件

1. **压缩 JSON** → 减少文件大小
2. **移除无效代币** → 清理数据
3. **修复地址格式** → 统一格式
4. **按链分割** → 如果需要

---

## 🎯 总结

`tokenlist.json` 是一个大型 Token List 文件，可以执行以下操作：

1. ✅ **验证**：验证格式和 Schema 符合性
2. 📊 **分析**：统计代币数量、链分布等
3. 🔍 **检查**：数据质量检查、查找问题
4. 🔄 **更新**：添加代币、更新版本
5. 🗜️ **优化**：压缩、清理、修复
6. 📤 **导出**：转换为其他格式
7. 🔧 **修复**：修复地址格式、移除无效项
8. 📈 **报告**：生成统计报告
9. 🔄 **对比**：与其他文件对比
10. 🚀 **使用**：在代码中使用

**建议定期验证和维护这个文件，确保数据质量和完整性！**

对照官方 `PopupContent.tsx` 的拉取结果已确认：

- 官方 **没有** `data-testid="popups"` 容器
- Toast 是在 **`ActivityPopupContent` 根节点** 上使用 `TestID.ActivityPopup`，关闭按钮用 `TestID.ActivityPopupCloseIcon`
- `FailedNetworkSwitchPopup` 走 `ToastRegularSimple`，**没有** 专用 test id

因此本地 **不必** 在 `<Toaster>` 上补 `Popups`；应对齐官方：在生产代码加 `ActivityPopup`，并把 Cypress 里 `TestID.Popups` 的断言改掉。

已完成对齐，变更如下：

### 生产代码

- `PopupContent.tsx`：在 `ActivityPopupContent` 根节点加 `testID={TestID.ActivityPopup}`，关闭按钮加 `testID={TestID.ActivityPopupCloseIcon}`

### `testIDs.ts`

- **新增**：`ActivityPopup`、`ActivityPopupCloseIcon`
- **移除**：`Popups`、`WalletHeader`、`SecondaryIdentifiers`、`SecondaryIdentifiersDropdown`

### Cypress

| 文件 | 改动 |
| ------ | ------ |
| `logging.test.ts` / `fees.test.ts` | `TestID.Popups` → `TestID.ActivityPopup` |
| `switch-network.test.ts` | 切链失败 toast 改为 `cy.contains('Failed to switch networks')`（与官方一致，无 test id） |
| `wallet-dropdown.test.ts` | 已 skip 的主题用例改为通过 `wallet-back` 旁 settings 标题断言颜色 |
| `uniTags.test.ts` | 最后一例改为断言 unitag 优先显示、ENS 不作为 primary（移除 secondary dropdown） |

yarn cypress:run:wallet --spec "cypress/e2e/wallet-dropdown.test.ts
