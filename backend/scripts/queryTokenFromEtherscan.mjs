/**
 * Script to query token info from Etherscan API
 * Usage: node server/scripts/queryTokenFromEtherscan.mjs <address> [chainId]
 */

const address = process.argv[2]
const chainIdArg = process.argv[3]

if (!address) {
  console.error('Usage: node server/scripts/queryTokenFromEtherscan.mjs <address> [chainId]')
  console.error('Example: node server/scripts/queryTokenFromEtherscan.mjs 0xd286511359a0b7F3D77D96A4FCe06a9226A24353 1')
  process.exit(1)
}

const chainId = chainIdArg ? parseInt(chainIdArg, 10) : 1

// Etherscan API endpoints for different chains
const ETHERSCAN_API_URLS = {
  1: 'https://api.etherscan.io/api',
  10: 'https://api-optimistic.etherscan.io/api',
  8453: 'https://api.basescan.org/api',
  42161: 'https://api.arbiscan.io/api',
  42220: 'https://api.celoscan.io/api',
  43114: 'https://api.snowtrace.io/api',
  81457: 'https://api.blastscan.io/api',
}

const apiKey = process.env.ETHERSCAN_API_KEY || 'YourApiKeyToken'
const apiUrl = ETHERSCAN_API_URLS[chainId] || ETHERSCAN_API_URLS[1]

console.log(`\n查询代币信息 (Etherscan API):`)
console.log(`地址: ${address}`)
console.log(`链 ID: ${chainId}`)
console.log(`API URL: ${apiUrl}`)
console.log(`\n正在查询...\n`)

try {
  // Query 1: Get contract source code to check if it's a contract
  const sourceCodeUrl = `${apiUrl}?module=contract&action=getsourcecode&address=${address}&apikey=${apiKey}`
  console.log(`查询 1: 检查合约源代码...`)
  const sourceCodeResponse = await fetch(sourceCodeUrl)
  const sourceCodeData = await sourceCodeResponse.json()

  if (sourceCodeData.status === '1' && sourceCodeData.result && sourceCodeData.result.length > 0) {
    const contractInfo = sourceCodeData.result[0]

    if (contractInfo.SourceCode && contractInfo.SourceCode !== '') {
      console.log(`✅ 合约信息:`)
      console.log(`合约名称: ${contractInfo.ContractName || 'N/A'}`)
      console.log(`编译器版本: ${contractInfo.CompilerVersion || 'N/A'}`)
      console.log(`是否已验证: 是`)
      console.log(`ABI: ${contractInfo.ABI ? '有' : '无'}`)

      // Try to extract token info from source code
      const sourceCode = contractInfo.SourceCode
      if (typeof sourceCode === 'string') {
        const symbolMatch = sourceCode.match(/symbol\s*[=:]\s*["']([^"']+)["']/i) || sourceCode.match(/string\s+public\s+symbol\s*=\s*["']([^"']+)["']/i)
        const nameMatch = sourceCode.match(/name\s*[=:]\s*["']([^"']+)["']/i) || sourceCode.match(/string\s+public\s+name\s*=\s*["']([^"']+)["']/i)
        const decimalsMatch = sourceCode.match(/decimals\s*[=:]\s*(\d+)/i) || sourceCode.match(/uint8\s+public\s+decimals\s*=\s*(\d+)/i)

        if (symbolMatch || nameMatch || decimalsMatch) {
          console.log(`\n✅ 从源代码提取的代币信息:`)
          if (symbolMatch) console.log(`Symbol: ${symbolMatch[1]}`)
          if (nameMatch) console.log(`Name: ${nameMatch[1]}`)
          if (decimalsMatch) console.log(`Decimals: ${decimalsMatch[1]}`)
        }
      }
    } else {
      console.log(`⚠️  该地址不是已验证的合约，或没有源代码`)
      console.log(`合约创建者: ${contractInfo.ContractCreator || 'N/A'}`)
      console.log(`创建交易哈希: ${contractInfo.TxHash || 'N/A'}`)
    }
  } else {
    console.log(`⚠️  无法获取合约源代码信息`)
  }

  // Query 2: Try to get token info using tokeninfo endpoint (if available)
  console.log(`\n查询 2: 使用 TokenInfo API...`)
  const tokenInfoUrl = `${apiUrl}?module=token&action=tokeninfo&contractaddress=${address}&apikey=${apiKey}`
  const tokenInfoResponse = await fetch(tokenInfoUrl)
  const tokenInfoData = await tokenInfoResponse.json()

  if (tokenInfoData.status === '1' && tokenInfoData.result && tokenInfoData.result.length > 0) {
    const token = tokenInfoData.result[0]
    console.log(`✅ 代币信息 (TokenInfo API):`)
    console.log(`Symbol: ${token.symbol || 'N/A'}`)
    console.log(`Name: ${token.tokenName || 'N/A'}`)
    console.log(`Decimals: ${token.divisor || 'N/A'}`)
    console.log(`总供应量: ${token.totalSupply || 'N/A'}`)
  } else {
    console.log(`⚠️  TokenInfo API 未返回数据`)

    // Query 3: Check if it's a token by looking at token transactions sent TO this address
    console.log(`\n查询 3: 检查代币交易记录 (作为接收方)...`)
    const txListUrl = `${apiUrl}?module=account&action=tokentx&address=${address}&startblock=0&endblock=99999999&page=1&offset=5&sort=desc&apikey=${apiKey}`
    const txResponse = await fetch(txListUrl)
    const txData = await txResponse.json()

    if (txData.status === '1' && txData.result && txData.result.length > 0) {
      const firstTx = txData.result[0]
      console.log(`✅ 找到代币交易记录 (作为接收方):`)
      console.log(`代币合约地址: ${firstTx.contractAddress || 'N/A'}`)
      console.log(`代币符号: ${firstTx.tokenSymbol || 'N/A'}`)
      console.log(`代币名称: ${firstTx.tokenName || 'N/A'}`)
      console.log(`小数位数: ${firstTx.tokenDecimal || 'N/A'}`)
      console.log(`\n⚠️  注意: 该地址是代币交易的接收方，不是代币合约本身`)
    } else {
      // Query 4: Check if it's a token by looking at token transactions sent FROM this address
      console.log(`\n查询 4: 检查代币交易记录 (作为发送方)...`)
      const txFromUrl = `${apiUrl}?module=account&action=tokentx&address=${address}&startblock=0&endblock=99999999&page=1&offset=5&sort=desc&apikey=${apiKey}`
      const txFromResponse = await fetch(txFromUrl)
      const txFromData = await txFromResponse.json()

      if (txFromData.status === '1' && txFromData.result && txFromData.result.length > 0) {
        const firstTx = txFromData.result[0]
        console.log(`✅ 找到代币交易记录 (作为发送方):`)
        console.log(`代币合约地址: ${firstTx.contractAddress || 'N/A'}`)
        console.log(`代币符号: ${firstTx.tokenSymbol || 'N/A'}`)
        console.log(`代币名称: ${firstTx.tokenName || 'N/A'}`)
        console.log(`小数位数: ${firstTx.tokenDecimal || 'N/A'}`)
        console.log(`\n⚠️  注意: 该地址是代币交易的发送方，不是代币合约本身`)
      } else {
        console.log(`❌ 未找到代币交易记录`)
        console.log(`\n可能原因:`)
        console.log(`1. 该地址不是 ERC20 代币合约`)
        console.log(`2. 该地址可能是一个普通账户地址`)
        console.log(`3. 该地址可能是其他类型的合约（如池子合约、工厂合约等）`)
        console.log(`4. 该地址可能是一个未使用的合约地址`)
      }
    }
  }

  // Query 5: Get account balance (native token)
  console.log(`\n查询 5: 获取原生代币余额...`)
  const balanceUrl = `${apiUrl}?module=account&action=balance&address=${address}&tag=latest&apikey=${apiKey}`
  const balanceResponse = await fetch(balanceUrl)
  const balanceData = await balanceResponse.json()

  if (balanceData.status === '1') {
    const balanceWei = BigInt(balanceData.result)
    const balanceEth = Number(balanceWei) / 1e18
    console.log(`💰 原生代币余额: ${balanceEth.toFixed(6)} ETH`)
  }

  // Query 6: Get code (check if it's a contract)
  console.log(`\n查询 6: 检查是否为合约地址...`)
  const codeUrl = `${apiUrl}?module=proxy&action=eth_getCode&address=${address}&tag=latest&apikey=${apiKey}`
  const codeResponse = await fetch(codeUrl)
  const codeData = await codeResponse.json()

  if (codeData.result) {
    const code = codeData.result
    if (code === '0x' || code === '0x0') {
      console.log(`❌ 该地址不是合约地址 (EOA - Externally Owned Account)`)
    } else {
      console.log(`✅ 该地址是合约地址`)
      console.log(`合约代码长度: ${(code.length - 2) / 2} 字节`)
    }
  }

  // Query 7: Get transaction count (nonce)
  console.log(`\n查询 7: 获取交易计数...`)
  const txCountUrl = `${apiUrl}?module=proxy&action=eth_getTransactionCount&address=${address}&tag=latest&apikey=${apiKey}`
  const txCountResponse = await fetch(txCountUrl)
  const txCountData = await txCountResponse.json()

  if (txCountData.result && txCountData.result !== '0x') {
    try {
      const txCount = parseInt(txCountData.result, 16)
      if (!isNaN(txCount)) {
        console.log(`交易计数 (Nonce): ${txCount}`)
        if (txCount === 0) {
          console.log(`⚠️  该地址从未发送过交易，可能是合约地址或未使用的地址`)
        }
      }
    } catch (e) {
      console.log(`⚠️  无法解析交易计数`)
    }
  } else {
    console.log(`交易计数: 0 (合约地址通常为 0)`)
  }

  // Query 8: Get normal transactions
  console.log(`\n查询 8: 获取普通交易记录...`)
  const normalTxUrl = `${apiUrl}?module=account&action=txlist&address=${address}&startblock=0&endblock=99999999&page=1&offset=5&sort=desc&apikey=${apiKey}`
  const normalTxResponse = await fetch(normalTxUrl)
  const normalTxData = await normalTxResponse.json()

  if (normalTxData.status === '1' && normalTxData.result && normalTxData.result.length > 0) {
    console.log(`✅ 找到 ${normalTxData.result.length} 条普通交易记录`)
    const firstTx = normalTxData.result[0]
    console.log(`最新交易:`)
    console.log(`  交易哈希: ${firstTx.hash}`)
    console.log(`  区块号: ${firstTx.blockNumber}`)
    console.log(`  时间戳: ${new Date(parseInt(firstTx.timeStamp) * 1000).toLocaleString()}`)
    console.log(`  发送方: ${firstTx.from}`)
    console.log(`  接收方: ${firstTx.to}`)
    console.log(`  价值: ${(parseInt(firstTx.value) / 1e18).toFixed(6)} ETH`)
    console.log(`  方法ID: ${firstTx.methodId || 'N/A'}`)
    console.log(`  函数名: ${firstTx.functionName || 'N/A'}`)
  } else {
    console.log(`⚠️  未找到普通交易记录`)
  }

  // Query 9: Get internal transactions
  console.log(`\n查询 9: 获取内部交易记录...`)
  const internalTxUrl = `${apiUrl}?module=account&action=txlistinternal&address=${address}&startblock=0&endblock=99999999&page=1&offset=5&sort=desc&apikey=${apiKey}`
  const internalTxResponse = await fetch(internalTxUrl)
  const internalTxData = await internalTxResponse.json()

  if (internalTxData.status === '1' && internalTxData.result && internalTxData.result.length > 0) {
    console.log(`✅ 找到 ${internalTxData.result.length} 条内部交易记录`)
    const firstInternalTx = internalTxData.result[0]
    console.log(`最新内部交易:`)
    console.log(`  交易哈希: ${firstInternalTx.hash}`)
    console.log(`  区块号: ${firstInternalTx.blockNumber}`)
    console.log(`  时间戳: ${new Date(parseInt(firstInternalTx.timeStamp) * 1000).toLocaleString()}`)
    console.log(`  发送方: ${firstInternalTx.from}`)
    console.log(`  接收方: ${firstInternalTx.to}`)
    console.log(`  价值: ${(parseInt(firstInternalTx.value) / 1e18).toFixed(6)} ETH`)
  } else {
    console.log(`⚠️  未找到内部交易记录`)
  }

  // Summary
  console.log(`\n${'='.repeat(60)}`)
  console.log(`总结:`)
  console.log(`地址: ${address}`)
  console.log(`Etherscan 链接: https://etherscan.io/address/${address}`)
  console.log(`\n建议:`)
  console.log(`1. 访问上面的 Etherscan 链接查看详细信息`)
  console.log(`2. 如果这是一个代币合约，检查合约代码中是否实现了 symbol() 和 name() 方法`)
  console.log(`3. 如果合约没有实现这些方法，可能需要手动添加到 localTokens.json`)
  console.log(`4. 检查该地址在 localPools.json 中的使用情况，确认其实际用途`)

} catch (error) {
  console.error(`\n❌ 查询出错:`, error.message)
  if (error.stack) {
    console.error(error.stack)
  }
}

process.exit(0)

