import express from 'express';
import axios from 'axios';

const router = express.Router();

// 代理到现有的 Uniswap 系统
const UNISWAP_API_BASE = process.env.REACT_APP_UNISWAP_BASE_API_URL || 'https://interface.gateway.uniswap.org';

// 代币基本信息
router.get('/:networkName/:tokenAddress', async (req, res) => {
  try {
    const { networkName, tokenAddress } = req.params;

    if (!tokenAddress) {
      return res.status(400).json({ error: 'Token address is required' });
    }

    // 转发到 Uniswap 的数据 API
    const uniswapDataUrl = `${UNISWAP_API_BASE}/v1/tokens/${networkName}/${tokenAddress}`;

    const response = await axios.get(uniswapDataUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.110 Safari/537.36',
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      }
    });

    // 返回代币基本信息
    res.json({
      success: true,
      data: response.data
    });
  } catch (error: any) {
    console.error('Error getting token info:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
