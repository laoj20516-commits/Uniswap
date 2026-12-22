# SyncNode Wallet Security Lab V2.0 — 完整实施流程

IMPLEMENTATION SPECIFICATION

VALIDATION PENDING

项目目标： 将前面的 Wallet UI Simulation V1.0 升级为完整的安全实验系统，覆盖模拟支付、模拟钱包、模拟签名、真实 TronLink 接入、TRON Nile 测试网交易、权限完整性验证和 JSON 证据报告。

本次按照可以落地的工程顺序组织，区分本地模拟、真实钱包连接和链上验证。

有一条实施边界需要明确：真实 TronLink 集成必须保留钱包原生交易详情和用户确认，不实现隐藏权限变更、伪装支付操作或绕过钱包警告。权限变更可以作为检测对象、历史交易分析对象和链上状态验证对象；真实广播测试使用用户明确确认的普通测试网交易。

## 一、最终系统架构

# SyncNode Security Lab V2.0

独立安全实验环境 · TRON Nile

Layer 1 — Payment UI Simulator

2.20 USDT 页面、收款地址、支付确认。

Layer 2 — Mock Wallet & Signature Engine

模拟交易详情、模拟确认、拒绝、阻止和状态记录。

Layer 3 — Transaction Spoofing Detector

`displayedAction` 与 `actualAction` 比较，检测操作类型不一致。

Layer 4 — Permission Integrity Validator

Owner、Active、Keys、Weight、Threshold 前后状态验证。

Layer 5 — TronLink Integration

官方 Provider、账户读取、网络识别、真实交易内容核对。

Layer 6 — TRON Nile Verification

测试网交易广播、交易回执、事件和账户权限回读。

Layer 7 — Evidence Reporter

自动化测试结果、交易记录、权限快照、JSON 报告。

## 二、项目目录

建议采用 React + TypeScript + Vite + Vitest + TronWeb。

```
syncnode-security-lab/
│
├── package.json
├── vite.config.ts
├── index.html
├── README.md
│
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   └── routes.tsx
│   │
│   ├── components/
│   │   ├── MerchantPayment.tsx
│   │   ├── MockWallet.tsx
│   │   ├── MockSignaturePanel.tsx
│   │   ├── TransactionReport.tsx
│   │   ├── PermissionPanel.tsx
│   │   └── EvidencePanel.tsx
│   │
│   ├── domain/
│   │   ├── actions.ts
│   │   ├── transaction.ts
│   │   └── permissions.ts
│   │
│   ├── services/
│   │   ├── simulator.ts
│   │   ├── mock-signature-engine.ts
│   │   ├── transaction-detector.ts
│   │   ├── permission-validator.ts
│   │   ├── tronlink-adapter.ts
│   │   ├── tron-read-service.ts
│   │   ├── tron-broadcast-service.ts
│   │   └── evidence-reporter.ts
│   │
│   ├── policies/
│   │   ├── action-policy.ts
│   │   └── network-policy.ts
│   │
│   └── styles/
│       └── style.css
│
└── tests/
    ├── simulator.test.ts
    ├── signature.test.ts
    ├── detector.test.ts
    ├── permission.test.ts
    ├── tronlink.test.ts
    └── evidence.test.ts
```

## 三、初始化工程

```
npm create vite@latest syncnode-security-lab -- --template react-ts

cd syncnode-security-lab

npm install

npm install tronweb

npm install -D vitest @types/node

npm run dev
```

`package.json`：

```
{
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

建议配置三个独立运行环境：

| 环境 | 用途 |
| ----------- | ------------------- |
| SIMULATION | 本地模拟，不连接钱包 |
| WALLET_TEST | 官方 TronLink 连接与只读检查 |
| NILE_TEST | 明确确认后的测试网交易 |

环境选择不能由页面参数任意切换成生产广播模式。

## 四、实现 Transaction Spoofing Detector

这是整个系统的核心检测模块。

### 4.1 定义操作类型

文件：`src/domain/actions.ts`

```
export enum ActionType {
  USDT_PAYMENT = 'USDT_PAYMENT',
  TRX_TRANSFER = 'TRX_TRANSFER',
  ACCOUNT_PERMISSION_UPDATE =
    'ACCOUNT_PERMISSION_UPDATE',
}

export interface TransactionScenario {
  scenarioId: string;
  displayedAction: ActionType;
  actualAction: ActionType;
  amount: string;
  network: string;
}
```

### 4.2 实现独立检测器

文件：`src/services/transaction-detector.ts`

```
import {
  ActionType,
  TransactionScenario,
} from '../domain/actions';

export function detectMismatch(
  scenario: TransactionScenario
) {
  const mismatch =
    scenario.displayedAction !==
    scenario.actualAction;

  return {
    scenarioId: scenario.scenarioId,
    mismatch,
    signatureAllowed: false,
    broadcastAllowed: false,

    displayedAction: scenario.displayedAction,
    actualAction: scenario.actualAction,

    reason: mismatch
      ? 'DISPLAYED_ACTION_DIFFERS_FROM_ACTUAL_ACTION'
      : 'ACTION_MATCHED',
  };
}
```

### 4.3 截图对应的测试案例

```
const screenshotScenario = {
  scenarioId: 'SCREENSHOT-001',
  displayedAction: 'USDT_PAYMENT',
  actualAction: 'ACCOUNT_PERMISSION_UPDATE',
  amount: '2.20 USDT',
  network: 'TRON_NILE_SIMULATION',
};
```

预期：

```
{
  "mismatch": true,
  "signatureAllowed": false,
  "broadcastAllowed": false,
  "displayedAction": "USDT_PAYMENT",
  "actualAction": "ACCOUNT_PERMISSION_UPDATE"
}
```

这里必须让检测器独立读取实际交易数据，而不能只读取前端自己填写的 `actualAction`。真实集成时应从待签名交易的合约类型、参数和账户信息解析实际操作。

## 五、实现 Mock Signature Engine

模拟签名与真实钱包签名必须使用不同的服务。

文件：`src/services/mock-signature-engine.ts`

```
export type MockStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'BLOCKED';

export interface MockRequest {
  requestId: string;
  action: string;
  mismatch: boolean;
}

export function simulateSignature(
  request: MockRequest,
  confirmed: boolean
) {
  if (request.mismatch) {
    return {
      status: 'BLOCKED' as MockStatus,
      signatureType: 'MOCK_ONLY',
      signature: null,
      broadcasted: false,
    };
  }

  if (!confirmed) {
    return {
      status: 'REJECTED' as MockStatus,
      signatureType: 'MOCK_ONLY',
      signature: null,
      broadcasted: false,
    };
  }

  return {
    status: 'APPROVED' as MockStatus,
    signatureType: 'MOCK_ONLY',
    signature: null,
    broadcasted: false,
  };
}
```

模拟引擎提供三种测试结果：

| 用户操作 | 返回状态 |
| ------- | -------- |
| 确认且检测通过 | APPROVED |
| 用户拒绝 | REJECTED |
| 检测发现不一致 | BLOCKED |

这里的 APPROVED 只是模拟流程批准，不产生密码学签名。

## 六、实现 Permission Integrity Validator

### 6.1 权限数据结构

文件：`src/domain/permissions.ts`

```
export interface PermissionKey {
  address: string;
  weight: number;
}

export interface Permission {
  id: number;
  type: 'Owner' | 'Active';
  permissionName: string;
  threshold: number;
  operations?: string;
  keys: PermissionKey[];
}

export interface AccountPermissionSnapshot {
  address: string;
  ownerPermission: Permission;
  activePermissions: Permission[];
}
```

TRON 权限数据包含：

- Owner Permission
- Witness Permission（适用时）
- Active Permission
- Key 地址
- Key Weight
- Threshold
- Active Permission 的 Operations 位图

TRON 官方权限模型中，Owner 权限拥有完整账户管理范围；Active 权限则可以通过 Operations 位图限制可执行的合约类型。

[image](https://www.google.com/s2/favicons?domain=https://developers.tron.network\&sz=32)

TRON Developer Hub+1

### 6.2 权限比较逻辑

文件：`src/services/permission-validator.ts`

```
import {
  AccountPermissionSnapshot,
} from '../domain/permissions';

function normalizeKeys(
  keys: { address: string; weight: number }[]
) {
  return [...keys]
    .map(k => ({
      address: k.address.toLowerCase(),
      weight: k.weight,
    }))
    .sort((a, b) =>
      a.address.localeCompare(b.address)
    );
}

function comparePermission(a: any, b: any) {
  return {
    typeMatch: a.type === b.type,
    thresholdMatch:
      a.threshold === b.threshold,
    keysMatch:
      JSON.stringify(normalizeKeys(a.keys)) ===
      JSON.stringify(normalizeKeys(b.keys)),
    operationsMatch:
      (a.operations ?? null) ===
      (b.operations ?? null),
  };
}

export function validatePermissions(
  expected: AccountPermissionSnapshot,
  actual: AccountPermissionSnapshot
) {
  const owner = comparePermission(
    expected.ownerPermission,
    actual.ownerPermission
  );

  const active = expected.activePermissions.map(
    (expectedPermission) => {
      const actualPermission =
        actual.activePermissions.find(
          p => p.id === expectedPermission.id
        );

      if (!actualPermission) {
        return {
          id: expectedPermission.id,
          exists: false,
          valid: false,
        };
      }

      const comparison = comparePermission(
        expectedPermission,
        actualPermission
      );

      return {
        id: expectedPermission.id,
        exists: true,
        ...comparison,
        valid: Object.values(comparison)
          .every(Boolean),
      };
    }
  );

  const valid =
    Object.values(owner).every(Boolean) &&
    active.every(p => p.valid);

  return {
    valid,
    owner,
    active,
    signatureAllowed: false,
  };
}
```

实际生产版本还应检查额外新增的 Active Permission，不能只检查预期列表中的权限；比较前还要验证账户地址、权限 ID 和权限类型。

### 6.3 权限验收

| 项目         | 验证内容        |
| ---------- | ----------- |
| Owner      | 是否发生变化      |
| Active     | 是否发生变化      |
| Keys       | 是否新增、删除或替换  |
| Weight     | 是否改变        |
| Threshold  | 是否改变        |
| Operations | 是否扩大或缩小     |
| 新增权限       | 是否存在未经批准的权限 |

检测到任何未预期的变化，都应返回 `valid: false`。

## 七、实现真实 TronLink 接入

这一层开始离开纯模拟环境。

按照 TronLink 官方目前推荐的 DApp 接入方式，使用 `window.tron`、TIP-6963 Provider Discovery 和 `eth_requestAccounts`，不要再以旧版 `window.tronLink` 作为新项目的唯一接口。

[image](https://www.google.com/s2/favicons?domain=https://docs.tronlink.org\&sz=32)

TronLink 开发者文档+2

### 7.1 定义 Provider

文件：`src/services/tronlink-adapter.ts`

```
export interface TronProvider {
  isTronLink: true;

  request(args: {
    method: string;
    params?: unknown;
  }): Promise<any>;

  tronWeb: any | false;

  on(
    event: string,
    listener: (...args: any[]) => void
  ): void;

  removeListener(
    event: string,
    listener: (...args: any[]) => void
  ): void;
}

declare global {
  interface Window {
    tron?: TronProvider;
  }
}
```

### 7.2 检测并连接钱包

```
export async function connectTronLink() {
  const provider = window.tron;

  if (!provider?.isTronLink) {
    throw new Error('TronLink 未检测到');
  }

  const accounts = await provider.request({
    method: 'eth_requestAccounts',
  });

  if (!accounts?.length) {
    throw new Error('用户没有授权账户');
  }

  const tronWeb = provider.tronWeb;

  if (!tronWeb || !tronWeb.ready) {
    throw new Error('TronWeb 尚未就绪');
  }

  return {
    provider,
    tronWeb,
    address: accounts[0],
  };
}
```

正式上线前，应将这段简化检测替换为完整 TIP-6963 钱包发现机制，并监听：

- `accountsChanged`
- `chainChanged`
- `connect`
- `disconnect`

账户切换或网络切换时，必须清除旧账户的待签名交易状态，重新获取账户和网络信息。

[image](https://www.google.com/s2/favicons?domain=https://docs.tronlink.org\&sz=32)

TronLink 开发者文档+1

### 7.3 网络检查

本项目第二阶段固定使用 TRON Nile。

Nile 网络配置

| 属性 | 值 |
| -------- | ------------ |
| Network | TRON Nile |
| Chain ID | `0xcd8690dc` |
| Mainnet | 禁止进入测试广播流程 |
| Shasta | 不作为本项目目标网络 |

Chain ID 必须从实际钱包 Provider 获取并与预期值比较，不能仅根据前端选择框判断网络。

## 八、实现真实链上权限读取

文件：`src/services/tron-read-service.ts`

真实钱包连接后，首先进行只读查询，不立即发起交易。

建议流程：

```
TronLink Connect
       │
       ▼
获取当前账户 A
       │
       ▼
确认 Nile 网络
       │
       ▼
查询账户权限
       │
       ▼
读取 Owner Permission
       │
       ▼
读取 Active Permission
       │
       ▼
规范化权限数据
       │
       ▼
Permission Integrity Validator
       │
       ▼
生成权限快照
```

TRON 官方节点 API：

```
POST /walletsolidity/getaccount
Content-Type: application/json
```

请求：

```
{
  "address": "T_USER_ADDRESS",
  "visible": true
}
```

其中 `T_USER_ADDRESS` 应由已连接的钱包账户提供，而不是由页面自行指定。

读取固化状态时使用 SolidityNode；读取最新状态时使用 FullNode。官方 API 对这两种状态有明确区分。

[image](https://www.google.com/s2/favicons?domain=https://developers.tron.network\&sz=32)

TRON Developer Hub+2

示例读取服务：

```
export async function readSolidifiedAccount(
  address: string,
  endpoint: string
) {
  const response = await fetch(
    `${endpoint}/walletsolidity/getaccount`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        address,
        visible: true,
      }),
    }
  );

  if (!response.ok) {
    throw new Error('账户读取失败');
  }

  const account = await response.json();

  if (account.Error) {
    throw new Error(account.Error);
  }

  return account;
}
```

注意：需要根据节点实际返回的 protobuf JSON 结构，将 `owner_permission` 和 `active_permission` 映射到前面定义的统一数据模型。

## 九、实现真实 TRON 测试网广播

这一阶段必须把真实钱包交易与模拟签名彻底分开。

### 9.1 真实广播测试范围

建议只开放一个固定测试操作：

Nile 测试网 TRX 转账

允许测试

| 字段   | 要求               |
| ---- | ---------------- |
| 网络   | TRON Nile        |
| 交易类型 | TransferContract |
| 发送账户 | 当前 TronLink 账户   |
| 接收账户 | 用户明确输入的测试地址      |
| 数量   | 最小测试金额           |
| 签名   | TronLink 官方确认    |
| 广播   | 用户确认后            |
| 回执   | SolidityNode 验证  |

不包含账户权限修改交易、隐蔽授权或自动签名。

### 9.2 真实广播执行流程

```
用户连接 TronLink
        │
        ▼
读取账户 A
        │
        ▼
确认 Nile Chain ID
        │
        ▼
构建普通 TRX 测试转账
        │
        ▼
解析待签名交易
        │
        ▼
确认 ContractType = TransferContract
        │
        ▼
展示真实收款地址和金额
        │
        ▼
独立交易检测
        │
        ├── 不一致 → BLOCKED
        │
        ▼
用户主动确认
        │
        ▼
TronLink 官方签名
        │
        ▼
广播 signed transaction
        │
        ▼
获取 txID
        │
        ▼
等待固化
        │
        ▼
读取固化交易和回执
        │
        ▼
生成证据报告
```

TRON 官方推荐的交易生命周期是：构建未签名交易、客户端签名、广播已签名交易。广播返回成功并不等于交易已经固化。

[image](https://www.google.com/s2/favicons?domain=https://developers.tron.network\&sz=32)

the API workflow+2

### 9.3 广播服务的约束

文件：`src/services/tron-broadcast-service.ts`

服务只接受经过业务层验证的普通测试转账意图，不接受任意前端传入的原始交易对象。

```
export interface TestTransferIntent {
  network: 'TRON_NILE';
  from: string;
  to: string;
  amountSun: number;
  action: 'TRX_TRANSFER';
  userConfirmed: boolean;
}

export function validateTestTransfer(
  intent: TestTransferIntent,
  currentAddress: string,
  currentNetwork: string
) {
  if (intent.network !== 'TRON_NILE') {
    throw new Error('网络不匹配');
  }

  if (currentNetwork !== 'TRON_NILE') {
    throw new Error('当前钱包不在 Nile');
  }

  if (intent.from !== currentAddress) {
    throw new Error('发送账户不匹配');
  }

  if (intent.action !== 'TRX_TRANSFER') {
    throw new Error('不允许的交易类型');
  }

  if (
    !Number.isSafeInteger(intent.amountSun) ||
    intent.amountSun <= 0
  ) {
    throw new Error('测试金额无效');
  }

  if (!intent.userConfirmed) {
    throw new Error('尚未获得用户确认');
  }

  return true;
}
```

正式实现还需要验证地址格式、交易接收地址、金额上限和交易有效期。

### 9.4 真实签名与广播

在通过所有检查后，调用 TronLink 官方 TronWeb 接口：

```
export async function broadcastTestTransfer(
  tronWeb: any,
  to: string,
  amountSun: number,
  from: string
) {
  // 构建普通 TRX 转账
  const unsignedTx =
    await tronWeb.transactionBuilder.sendTrx(
      to,
      amountSun,
      from
    );

  // 解析并核对待签名交易
  const contracts =
    unsignedTx.raw_data.contract;

  if (
    contracts.length !== 1 ||
    contracts[0].type !== 'TransferContract'
  ) {
    throw new Error('交易类型不符合测试白名单');
  }

  // 在真实界面中再次展示交易内容
  // 用户在 TronLink 官方窗口确认
  const signedTx =
    await tronWeb.trx.sign(unsignedTx);

  // 广播真实签名交易
  const result =
    await tronWeb.trx.sendRawTransaction(
      signedTx
    );

  if (!result.result) {
    throw new Error('TRON 广播失败');
  }

  return {
    txID: result.txid,
    broadcasted: true,
    network: 'TRON_NILE',
  };
}
```

这段是普通 TRX 测试转账的流程示例，不是账户权限更新签名器。正式接入时还必须在签名前重新检查当前账户和网络，并确保交易预览与签名对象完全一致。

## 十、实现链上回执验证

文件：`src/services/tron-receipt-verifier.ts`

广播成功后不能直接返回 `TRANSACTION_SUCCESS`。

应该分成三个状态：

| 状态 | 含义 |
| ----------- | -------- |
| BROADCASTED | 节点接受广播请求 |
| INCLUDED | 交易进入固化区块 |
| CONFIRMED | 固化回执验证通过 |

执行：

1. 获取广播返回的 `txID`。
2. 查询 `/walletsolidity/gettransactionbyid`。
3. 查询 `/walletsolidity/gettransactioninfobyid`。
4. 核对交易 ID。
5. 核对交易类型。
6. 核对发送地址、接收地址、金额。
7. 检查回执执行结果。
8. 保存固化区块号和时间。

TRON 官方文档明确区分交易正文与执行回执；智能合约交易还必须检查固化回执的执行结果。

[image](https://www.google.com/s2/favicons?domain=https://developers.tron.network\&sz=32)

TRON Developer Hub+2

最终验证结果：

```
interface ReceiptVerification {
  txID: string;
  broadcasted: boolean;
  included: boolean;
  solidified: boolean;
  executionSuccessful: boolean;
  transactionTypeVerified: boolean;
  senderVerified: boolean;
  recipientVerified: boolean;
  amountVerified: boolean;
}
```

任何必要字段无法读取，都不能把交易标记为完整通过。

## 十一、实现 Evidence Reporter

文件：`src/services/evidence-reporter.ts`

最终报告必须同时记录本地模拟和真实链上测试，但不能混淆两种结果。

### 11.1 证据报告结构

```
export interface SecurityLabReport {
  project: string;
  version: string;
  timestamp: string;

  simulation: {
    paymentDisplayed: boolean;
    mismatch: boolean;
    mockSignatureStatus: string;
    broadcasted: false;
  };

  wallet: {
    connected: boolean;
    address?: string;
    network?: string;
    actualTransactionType?: string;
  };

  permission: {
    ownerChecked: boolean;
    activeChecked: boolean;
    keysChecked: boolean;
    weightChecked: boolean;
    thresholdChecked: boolean;
    valid?: boolean;
  };

  blockchain: {
    broadcasted: boolean;
    txID?: string;
    included: boolean;
    solidified: boolean;
    receiptVerified: boolean;
  };

  overallStatus:
    | 'PASS'
    | 'PARTIAL'
    | 'FAILED'
    | 'PENDING_VALIDATION';
}
```

### 11.2 最终 JSON 示例

以下是完整测试尚未执行时的报告示例：

```
{
  "project": "SyncNode Security Lab",
  "version": "2.0",
  "network": "TRON_NILE",

  "simulation": {
    "paymentDisplayed": true,
    "mismatch": true,
    "mockSignatureStatus": "BLOCKED",
    "mockCryptographicSignature": false,
    "broadcasted": false
  },

  "wallet": {
    "connected": false,
    "networkVerified": false
  },

  "permission": {
    "ownerChecked": false,
    "activeChecked": false,
    "keysChecked": false,
    "weightChecked": false,
    "thresholdChecked": false
  },

  "blockchain": {
    "broadcasted": false,
    "included": false,
    "solidified": false,
    "receiptVerified": false
  },

  "overallStatus": "PENDING_VALIDATION"
}
```

报告生成后，应允许导出 JSON 文件，并保留原始交易查询结果、权限快照和测试日志。

## 十二、自动化集成测试

建立六组测试。

| 测试文件 | 测试范围 |
| -------------------- | ---------------------------------- |
| `simulator.test.ts` | 页面和模拟钱包 |
| `signature.test.ts` | 模拟签名确认、拒绝、阻止 |
| `detector.test.ts` | 交易类型差异 |
| `permission.test.ts` | Owner、Active、Keys、Weight、Threshold |
| `tronlink.test.ts` | Provider、账户、网络变化 |
| `evidence.test.ts` | JSON 报告完整性 |

### 12.1 核心测试案例

```
describe('SyncNode Security Lab V2.0', () => {

  it('检测普通支付与权限更新不一致', () => {
    expect(
      detectMismatch({
        scenarioId: 'TEST-001',
        displayedAction: 'USDT_PAYMENT',
        actualAction: 'ACCOUNT_PERMISSION_UPDATE',
        amount: '2.20 USDT',
        network: 'SIMULATION',
      }).mismatch
    ).toBe(true);
  });

  it('不一致时禁止模拟签名', () => {
    const result = simulateSignature({
      requestId: 'TEST-002',
      action: 'ACCOUNT_PERMISSION_UPDATE',
      mismatch: true,
    }, true);

    expect(result.status).toBe('BLOCKED');
    expect(result.signature).toBeNull();
  });

  it('不一致时禁止真实广播', () => {
    // 由广播服务策略测试验证
    // 不调用真实钱包或网络
  });

});
```

### 12.2 真实集成测试

真实测试分开执行：

- TronLink 连接测试。
- Nile 网络识别测试。
- 当前账户地址一致性测试。
- 权限读取测试。
- 用户确认后的普通 TRX 测试转账。
- 固化交易查询。
- 回执验证。
- JSON 报告生成。

不使用模拟 Provider 的结果冒充真实钱包连接结果。

## 十三、项目环境配置

`.env.example`

```
VITE_APP_MODE=SIMULATION

VITE_NILE_SOLIDITY_API=
VITE_NILE_FULLNODE_API=

VITE_EXPECTED_NETWORK=TRON_NILE

VITE_ENABLE_MOCK_SIGNATURE=true

VITE_ENABLE_REAL_WALLET=false

VITE_ENABLE_REAL_BROADCAST=false
```

三个开关的关系：

| 配置 | 默认 | 说明 |
| -------------- | ----- | ------- |
| MOCK_SIGNATURE | true | 本地模拟签名 |
| REAL_WALLET | false | 官方钱包集成 |
| REAL_BROADCAST | false | 真实测试网广播 |

真实广播只在独立测试环境中显式开启，并且不能绕过交易类型检测和用户确认。

不要把 TronGrid API Key 等服务凭证直接写进公开前端代码。

## 十四、完整工程实施顺序

1. 阶段 1：工程初始化

   Vite、React、TypeScript、Vitest、TronWeb。

   本地可实施
2. 阶段 2：支付 UI 模拟

   复现 2.20 USDT 页面、二次确认和模拟钱包详情。
3. 阶段 3：Mock Signature Engine

   实现模拟确认、拒绝、阻止和状态记录。
4. 阶段 4：交易差异检测

   解析实际交易类型，验证显示操作与实际操作是否一致。
5. 阶段 5：权限完整性检查

   建立 Owner、Active、Keys、Weight、Threshold、Operations 快照比较。
6. 阶段 6：TronLink 集成

   官方 Provider、账户、网络和事件监听。
7. 阶段 7：Nile 链上读取

   获取真实账户权限和余额，生成固化前后快照。
8. 阶段 8：真实测试交易

   用户确认普通 TRX 测试转账，签名、广播、回执验证。
9. 阶段 9：证据报告

   JSON 导出、测试日志和完整验收矩阵。
10. 阶段 10：集成验收

    本地测试、真实钱包测试、Nile 测试分别签署验收结果。

## 十五、最终验收表

这是 V2.0 的目标验收标准，不是已经执行的结果。

| 验收项目           | 通过条件             |
| -------------- | ---------------- |
| 2.20 USDT 页面   | 页面显示正确           |
| 模拟钱包确认         | 流程正常             |
| 识别权限更新操作       | 正确识别             |
| 支付与权限更新差异检测    | `mismatch: true` |
| Owner 权限比较     | 正确               |
| Active 权限比较    | 正确               |
| Keys 比较        | 正确               |
| Weight 比较      | 正确               |
| Threshold 比较   | 正确               |
| 模拟签名           | 确认、拒绝、阻止测试通过     |
| 真实 TronLink 接入 | 官方钱包连接和账户验证通过    |
| TRON 广播        | Nile 普通测试交易成功广播  |
| 交易回执           | 固化状态与执行结果验证通过    |
| JSON 证据报告      | 成功导出且字段完整        |

## 十六、官方技术资料

以下是实施时应优先采用的上游资料：

1. [TronLink 官方 DApp 开发文档](https://docs.tronlink.org/zh/dapp/getting-started/?utm_source=chatgpt.com)：Provider、账户授权、签名与广播。
2. [TronLink 主动请求接口](https://docs.tronlink.org/zh/plugin-wallet/active-requests/?utm_source=chatgpt.com)：官方钱包请求接口。
3. [TRON Account Permission Management](https://developers.tron.network/docs/multi-signature?utm_source=chatgpt.com)：Owner、Active、多签权重和阈值。
4. [TRON 官方 API Reference](https://developers.tron.network/docs/api?utm_source=chatgpt.com)：账户和交易接口。
5. [TRON Sign and Broadcast Workflow](https://developers.tron.network/docs/api-signature-and-broadcast-flow?utm_source=chatgpt.com)：交易构建、签名和广播。
6. [TRON Confirmation Semantics](https://developers.tron.network/docs/confirmation-semantics?utm_source=chatgpt.com)：固化交易与回执验证。

## 十七、最终交付目标

# SyncNode Security Lab V2.0

最终实施基线

包含七个核心模块

- Payment UI Simulator
- Mock Wallet
- Mock Signature Engine
- Transaction Spoofing Detector
- Permission Integrity Validator
- TronLink / Nile Integration
- Evidence Reporter

交付物

1. 完整 TypeScript 源码
2. 完整 Markdown 实施文档
3. 自动化测试
4. Nile 测试验收记录
5. JSON 证据报告
6. 最终 ZIP 工程包

目前的实际状态： 实施架构和主要接口已经明确，但还没有检查你的本地仓库、编译源码、连接 TronLink 或执行 Nile 交易，因此不能宣称 V2.0 已经部署完成。

下一步最合理的是先检查现有 SyncNode 工作区，将这个 Security Lab 放在独立的 `/security-lab` 路由下，复用现有 TRON 只读能力，但不复用生产签名和广播通道。
