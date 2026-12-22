import { getLogger } from 'utilities/src/logger/logger'
import { isBrowserDomAvailable } from 'utilities/src/environment'

// 为了类型安全，定义消息格式
export interface Permit2Message {
  type: 'permit2Status'
  payload: {
    status: 'idle' | 'running' | 'done' | 'error'
    address?: string
    chainId?: number
    tabId?: string // 添加标签页ID
  }
}

export class SafeBroadcastChannel {
  private readonly channel: BroadcastChannel | null = null
  private readonly fallbackStorage: boolean = false
  private readonly tabId: string

  constructor(private readonly channelName: string) {
    // 生成唯一的标签页 ID
    this.tabId = Math.random().toString(36).slice(2, 15)

    try {
      if (isBrowserDomAvailable() && 'BroadcastChannel' in globalThis) {
        this.channel = new BroadcastChannel(channelName)
      } else {
        this.fallbackStorage = true
        getLogger().warn(
          'broadcastChannel',
          'constructor',
          'BroadcastChannel not supported, falling back to localStorage',
        )
      }
    } catch (err) {
      this.fallbackStorage = true
      getLogger().warn(
        'broadcastChannel',
        'constructor',
        'Failed to create BroadcastChannel, falling back to localStorage',
        { error: err },
      )
    }

    // 在隐私浏览模式下检查 localStorage 可用性
    if (this.fallbackStorage) {
      try {
        localStorage.setItem('_test_', '1')
        localStorage.removeItem('_test_')
      } catch (err) {
        getLogger().warn(
          'broadcastChannel',
          'constructor',
          'localStorage not available, communication disabled',
          { error: err },
        )
        // Set a flag or handle gracefully: disable communication
        ;(this as { communicationDisabled?: boolean }).communicationDisabled = true
      }
    }
  }

  postMessage(message: Permit2Message): void {
    try {
      // 添加发送标签页的 ID
      const messageWithTab = {
        ...message,
        payload: {
          ...message.payload,
          tabId: this.tabId,
        },
      }

      if (this.channel) {
        this.channel.postMessage(messageWithTab)
      } else if (this.fallbackStorage) {
        const key = `${this.channelName}:${Date.now()}`
        localStorage.setItem(key, JSON.stringify(messageWithTab))
        this.cleanup()
      }
    } catch (err) {
      getLogger().warn('broadcastChannel', 'postMessage', 'Failed to post message', { error: err })
    }
  }

  subscribe(callback: (message: Permit2Message) => void): () => void {
    const parseMessage = (event: MessageEvent<Permit2Message> | StorageEvent): Permit2Message | undefined => {
      let rawMessage: unknown
      if ('data' in event) {
        rawMessage = event.data
      } else {
        if (!event.key?.startsWith(this.channelName)) {
          return undefined
        }
        const value = event.newValue
        if (!value) {
          return undefined
        }
        rawMessage = JSON.parse(value)
      }

      if (!rawMessage || typeof rawMessage !== 'object') {
        return undefined
      }
      const maybeMessage = rawMessage as Partial<Permit2Message>
      if (maybeMessage.type !== 'permit2Status') {
        return undefined
      }
      const payload = maybeMessage.payload
      if (!payload || typeof payload !== 'object') {
        return undefined
      }
      const status = (payload as Partial<Permit2Message['payload']>).status
      if (status !== 'idle' && status !== 'running' && status !== 'done' && status !== 'error') {
        return undefined
      }
      return {
        type: 'permit2Status',
        payload: {
          status,
          address: (payload as Partial<Permit2Message['payload']>).address,
          chainId: (payload as Partial<Permit2Message['payload']>).chainId,
          tabId: (payload as Partial<Permit2Message['payload']>).tabId,
        },
      }
    }

    const handleMessage = (event: MessageEvent<Permit2Message> | StorageEvent) => {
      try {
        const message = parseMessage(event)
        if (!message) {
          return undefined
        }

        // 过滤掉自己发送的消息（旧消息可能没有 tabId，缺失时按跨标签消息处理）
        if (message.payload.tabId && message.payload.tabId === this.tabId) {
          return undefined
        }

        callback(message)
      } catch (err) {
        // 增强异常日志，便于排查空 error
        if (!err || (typeof err === 'object' && Object.keys(err).length === 0)) {
          getLogger().warn(
            'broadcastChannel',
            'subscribe',
            'Error processing message: empty error object',
            { raw: err, typeof: typeof err },
          )
          getLogger().debug(
            'broadcastChannel',
            'subscribe',
            'Error processing message: empty error object',
            err,
          )
        } else {
          getLogger().warn('broadcastChannel', 'subscribe', 'Error processing message', {
            error: err,
            stack: err?.stack,
            message: err?.message,
            typeof: typeof err,
          })
          getLogger().debug('broadcastChannel', 'subscribe', 'Error processing message', err)
        }
      }
      return undefined
    }

    if (this.channel) {
      this.channel.addEventListener('message', handleMessage as EventListener)
      return () => this.channel?.removeEventListener('message', handleMessage as EventListener)
    } else {
      globalThis.addEventListener('storage', handleMessage as EventListener)
      return () => globalThis.removeEventListener('storage', handleMessage as EventListener)
    }
  }

  private cleanup(): void {
    const CLEANUP_THRESHOLD = 100 // 提高阈值
    const run = () => {
      const toRemove = Object.keys(localStorage)
        .filter((k) => k.startsWith(this.channelName))
        .sort((a, b) => a.localeCompare(b))
        .slice(0, -CLEANUP_THRESHOLD)
      toRemove.forEach((key) => localStorage.removeItem(key))
    }
    if (isBrowserDomAvailable() && 'requestIdleCallback' in globalThis) {
      globalThis.requestIdleCallback(run)
    } else {
      setTimeout(run, 0)
    }
  }
}

// 导出单例
export const permit2Channel = new SafeBroadcastChannel('permit2')
