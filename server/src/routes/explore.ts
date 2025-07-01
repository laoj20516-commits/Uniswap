import express from 'express';
import axios from 'axios';

const router = express.Router();

// 代理到现有的 Uniswap 系统
const UNISWAP_API_BASE = process.env.REACT_APP_UNISWAP_BASE_API_URL || 'https://interface.gateway.uniswap.org';

// 代币数据增强
router.get('/tokens/:networkName/:tokenAddress', async (req, res) => {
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

    // 返回增强的数据
    res.json({
      success: true,
      data: response.data
    });
  } catch (error: any) {
    console.error('Error getting token data:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 池子数据增强
router.get('/pools/:networkName/:poolAddress', async (req, res) => {
  try {
    const { networkName, poolAddress } = req.params;

    if (!poolAddress) {
      return res.status(400).json({ error: 'Pool address is required' });
    }

    // 转发到 Uniswap 的数据 API
    const uniswapDataUrl = `${UNISWAP_API_BASE}/v1/pools/${networkName}/${poolAddress}`;

    const response = await axios.get(uniswapDataUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.110 Safari/537.36',
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      }
    });

    // 返回增强的数据
    res.json({
      success: true,
      data: response.data
    });
  } catch (error: any) {
    console.error('Error getting pool data:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
