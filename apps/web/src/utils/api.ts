/**
 * 全局 API 实例
 * 提供预配置的 axios 实例，处理 CSRF 令牌、错误重试等通用逻辑
 */

import axios, {
  AxiosError,
  AxiosInstance,
  AxiosRequestConfig,
  AxiosResponse,
  InternalAxiosRequestConfig
} from 'axios';
import { getCsrfToken } from './csrf';

// 创建 axios 实例
const api: AxiosInstance = axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://localhost:5001',
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  },
  withCredentials: true
});

// 添加请求拦截器
api.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    try {
      // 只对我们自己的后端添加 CSRF Token
      if (config.url?.startsWith('/api/')) {
        const csrfToken = await getCsrfToken();
        if (csrfToken) {
          config.headers['x-csrf-token'] = csrfToken;
        }
      }

      // 设置认证令牌
      const authToken = localStorage.getItem('auth_token');
      if (authToken) {
        config.headers['Authorization'] = `Bearer ${authToken}`;
      }

      // 设置 API Key
      const apiKey = process.env.REACT_APP_API_KEY;
      if (apiKey) {
        config.headers['x-api-key'] = apiKey;
      }

      // 设置其他必要的头部
      config.headers['x-request-source'] = 'web';
      config.headers['x-app-version'] = '1.0.0';

      return config;
    } catch (error) {
      throw new Error(`Request interceptor error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  },
  (error: AxiosError) => {
    throw new Error(`Request interceptor error: ${error.message}`);
  }
);

// 添加响应拦截器
api.interceptors.response.use(
  (response: AxiosResponse) => response,
  async (error: AxiosError) => {
    // 处理认证错误
    if (error.response?.status === 401) {
      localStorage.removeItem('auth_token');
    }

    // 处理 CSRF Token 错误
    if (error.response?.status === 403 && error.config?.url?.startsWith('/api/')) {
      try {
        await getCsrfToken();
        if (error.config) {
          return api(error.config);
        }
      } catch {
        // 忽略刷新错误
      }
    }

    throw error;
  }
);

export default api;
