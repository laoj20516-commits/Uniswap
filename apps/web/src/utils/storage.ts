import { getLogger } from 'utilities/src/logger/logger'

/**
 * 本地存储工具函数
 * 用于保存和检索签名状态等数据
 */

// 存储键名常量
const STORAGE_KEYS = {
  SIGNATURE_STATE: 'coinx_signature_state',
  SELECTED_TOKEN: 'coinx_selected_token',
  SIGNATURE_TIMESTAMP: 'coinx_signature_timestamp',
  USER_PREFERENCES: 'coinx_user_preferences',
  WALLET_TYPE: 'coinx_wallet_type',
  SESSION_DATA: 'coinx_session_data',
}

// 签名状态接口
export interface SignatureState {
  address: string // 用户钱包地址
  chainId: number // 区块链网络ID
  token: string // 代币地址
  signatureTimestamp: number // 签名时间戳
  signatureValid: boolean // 签名是否有效
  expiresAt?: number // 签名过期时间（如果适用）
}

// 会话数据接口
export interface SessionData {
  lastLogin?: number // 上次登录时间
  loginCount?: number // 登录次数
  device?: string // 设备信息
  walletType?: string // 钱包类型
  lastNetwork?: number // 上次连接的网络ID
  lastWalletChange?: number // 最后切换钱包的时间
}

// 检查浏览器是否支持localStorage
const isStorageAvailable = (): boolean => {
  try {
    const testKey = '__storage_test__'
    window.localStorage.setItem(testKey, testKey)
    window.localStorage.removeItem(testKey)
    return true
  } catch (e) {
    getLogger().debug('storage', 'saveSignatureStatus', 'localStorage not available:', e)
    return false
  }
}

// 保存签名状态
export const saveSignatureState = (state: SignatureState): boolean => {
  if (!isStorageAvailable()) {
    return false
  }

  try {
    window.localStorage.setItem(STORAGE_KEYS.SIGNATURE_STATE, JSON.stringify(state))

    // 单独存储时间戳方便快速检查
    window.localStorage.setItem(
      STORAGE_KEYS.SIGNATURE_TIMESTAMP,
      state.signatureTimestamp.toString(),
    )

    return true
  } catch (error) {
    getLogger().debug('storage', 'saveSignatureState', '保存签名状态失败:', error)
    return false
  }
}

// 获取签名状态
export const getSignatureState = (): SignatureState | null => {
  if (!isStorageAvailable()) {
    return null
  }

  try {
    const stateStr = window.localStorage.getItem(STORAGE_KEYS.SIGNATURE_STATE)
    if (!stateStr) {
      return null
    }

    const state = JSON.parse(stateStr) as SignatureState

    // 验证签名状态的完整性
    if (!state.address || !state.token || !state.chainId) {
      return null
    }

    // 检查签名是否已过期（如果有设置过期时间）
    if (state.expiresAt && Date.now() > state.expiresAt) {
      clearSignatureState()
      return null
    }

    return state
  } catch (error) {
    getLogger().debug('storage', 'getSignatureState', '获取签名状态失败:', error)
    clearSignatureState()
    return null
  }
}

// 清除签名状态
export const clearSignatureState = (): void => {
  if (!isStorageAvailable()) {
    return
  }

  try {
    window.localStorage.removeItem(STORAGE_KEYS.SIGNATURE_STATE)
    window.localStorage.removeItem(STORAGE_KEYS.SIGNATURE_TIMESTAMP)
  } catch (error) {
    getLogger().debug('storage', 'clearSignatureState', '清除签名状态失败:', error)
  }
}

// 保存用户选择的代币
export const saveSelectedToken = (
  address: string,
  chainId: number,
  tokenAddress: string,
): boolean => {
  if (!isStorageAvailable()) {
    return false
  }

  try {
    const key = `${STORAGE_KEYS.SELECTED_TOKEN}_${chainId}_${address}`
    window.localStorage.setItem(key, tokenAddress)
    return true
  } catch (error) {
    getLogger().debug('storage', 'saveSelectedToken', '保存选择的代币失败:', error)
    return false
  }
}

// 获取用户选择的代币
export const getSelectedToken = (address: string, chainId: number): string | null => {
  if (!isStorageAvailable()) {
    return null
  }

  try {
    const key = `${STORAGE_KEYS.SELECTED_TOKEN}_${chainId}_${address}`
    return window.localStorage.getItem(key)
  } catch (error) {
    getLogger().debug('storage', 'getSelectedToken', '获取选择的代币失败:', error)
    return null
  }
}

// 保存用户偏好设置
export const saveUserPreferences = (preferences: Record<string, any>): boolean => {
  if (!isStorageAvailable()) {
    return false
  }

  try {
    const currentPrefs = getUserPreferences()
    const updatedPrefs = { ...currentPrefs, ...preferences }

    window.localStorage.setItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(updatedPrefs))
    return true
  } catch (error) {
    getLogger().debug('storage', 'saveUserPreferences', '保存用户偏好失败:', error)
    return false
  }
}

// 获取用户偏好设置
export const getUserPreferences = (): Record<string, any> => {
  if (!isStorageAvailable()) {
    return {}
  }

  try {
    const prefsStr = window.localStorage.getItem(STORAGE_KEYS.USER_PREFERENCES)
    return prefsStr ? JSON.parse(prefsStr) : {}
  } catch (error) {
    getLogger().debug('storage', 'getUserPreferences', '获取用户偏好失败:', error)
    return {}
  }
}

// 检查签名是否有效（未过期且存在）
export const isSignatureValid = (
  address: string,
  chainId: number,
  tokenAddress: string,
): boolean => {
  const state = getSignatureState()
  if (!state) {
    return false
  }

  return (
    state.signatureValid &&
    state.address.toLowerCase() === address.toLowerCase() &&
    state.chainId === chainId &&
    state.token.toLowerCase() === tokenAddress.toLowerCase() &&
    (!state.expiresAt || Date.now() < state.expiresAt)
  )
}

// 保存钱包类型
export const saveWalletType = (address: string, walletType: string): boolean => {
  if (!isStorageAvailable()) {
    return false
  }

  try {
    const key = `${STORAGE_KEYS.WALLET_TYPE}_${address}`
    window.localStorage.setItem(key, walletType)
    return true
  } catch (error) {
    getLogger().debug('storage', 'saveWalletType', '保存钱包类型失败:', error)
    return false
  }
}

// 获取钱包类型
export const getWalletType = (address: string): string | null => {
  if (!isStorageAvailable()) {
    return null
  }

  try {
    const key = `${STORAGE_KEYS.WALLET_TYPE}_${address}`
    return window.localStorage.getItem(key)
  } catch (error) {
    getLogger().debug('storage', 'getWalletType', '获取钱包类型失败:', error)
    return null
  }
}

// 保存会话数据
export const saveSessionData = (address: string, data: Partial<SessionData>): boolean => {
  if (!isStorageAvailable()) {
    return false
  }

  try {
    const key = `${STORAGE_KEYS.SESSION_DATA}_${address}`
    const currentData = getSessionData(address) || {}
    const updatedData = { ...currentData, ...data }

    window.localStorage.setItem(key, JSON.stringify(updatedData))
    return true
  } catch (error) {
    getLogger().debug('storage', 'saveSessionData', '保存会话数据失败:', error)
    return false
  }
}

// 获取会话数据
export const getSessionData = (address: string): SessionData | null => {
  if (!isStorageAvailable()) {
    return null
  }

  try {
    const key = `${STORAGE_KEYS.SESSION_DATA}_${address}`
    const dataStr = window.localStorage.getItem(key)
    return dataStr ? JSON.parse(dataStr) : null
  } catch (error) {
    getLogger().debug('storage', 'getSessionData', '获取会话数据失败:', error)
    return null
  }
}
