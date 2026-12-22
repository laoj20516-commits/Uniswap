# V4RouterWithNative 部署

部署合约：`V4RouterWithNative(poolManager, weth9)`。

## 方式一：环境变量 + forge script（推荐）

```bash
export POOL_MANAGER=0x498581fF718922c3f8e6A244956aF099B2652b2b
export WETH9=0x4200000000000000000000000000000000000006
export RPC_URL=https://mainnet.base.org
export PRIVATE_KEY=0x...

cd packages/v4-periphery
forge script script/DeployV4RouterWithNative.s.sol:DeployV4RouterWithNative \
  --broadcast \
  --rpc-url $RPC_URL \
  --private-key $PRIVATE_KEY
```

在已支持链（Base / Base Sepolia / Sepolia / Arbitrum One / Mainnet）上可不设 `POOL_MANAGER` 和 `WETH9`，脚本会使用该链默认地址。

## 方式二：使用部署脚本

```bash
cd packages/v4-periphery
cp .env.example .env
# 编辑 .env，填写 RPC_URL、PRIVATE_KEY，可选 POOL_MANAGER、WETH9

# Bash
chmod +x script/deploy.sh
./script/deploy.sh

# PowerShell (Windows)
.\script\deploy.ps1
```

## 方式三：显式传参

```bash
forge script script/DeployV4RouterWithNative.s.sol:DeployV4RouterWithNative \
  --broadcast \
  --sig "run(address,address)" \
  --rpc-url $RPC_URL \
  --private-key $PRIVATE_KEY \
  0x<POOL_MANAGER> 0x<WETH9>
```

## 链默认地址（未设置 env 时）

| Chain         | Chain ID | POOL_MANAGER (v4) | WETH9              |
|---------------|----------|-------------------|--------------------|
| Base          | 8453     | 0x498581...2b2b   | 0x4200...0006      |
| Base Sepolia  | 84532    | 0x05E733...03408  | 0x4200...0006      |
| Sepolia       | 11155111 | 0xE03A10...03543  | 0xfFf997...4d6B14  |
| Arbitrum One  | 42161    | 0x360E68...9FB32  | 0x82aF49...3fBab1  |
| Mainnet       | 1        | 0x000000...8A90   | 0xC02aaA...56Cc2   |

部署成功后日志会输出 `V4RouterWithNative <address>`，交易详情在 `broadcast/` 目录。
