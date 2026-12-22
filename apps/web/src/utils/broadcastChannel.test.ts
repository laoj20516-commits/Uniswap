import { SafeBroadcastChannel, type Permit2Message } from 'utils/broadcastChannel'

class MockBroadcastChannel {
  private static byName: Record<string, MockBroadcastChannel[]> = {}
  private listeners = new Set<(event: MessageEvent<Permit2Message>) => void>()
  constructor(private readonly name: string) {
    MockBroadcastChannel.byName[name] = [...(MockBroadcastChannel.byName[name] ?? []), this]
  }

  static emit(name: string, data: unknown): void {
    const channels = MockBroadcastChannel.byName[name] ?? []
    const event = { data } as MessageEvent<Permit2Message>
    for (const channel of channels) {
      for (const listener of channel.listeners) {
        listener(event)
      }
    }
  }

  addEventListener(_type: 'message', listener: EventListener): void {
    this.listeners.add(listener as (event: MessageEvent<Permit2Message>) => void)
  }

  removeEventListener(_type: 'message', listener: EventListener): void {
    this.listeners.delete(listener as (event: MessageEvent<Permit2Message>) => void)
  }

  postMessage(data: Permit2Message): void {
    MockBroadcastChannel.emit(this.name, data)
  }
}

describe('SafeBroadcastChannel', () => {
  beforeEach(() => {
    ;(MockBroadcastChannel as unknown as { byName: Record<string, MockBroadcastChannel[]> }).byName = {}
    ;(window as unknown as { BroadcastChannel: typeof MockBroadcastChannel }).BroadcastChannel =
      MockBroadcastChannel
  })

  it('should process legacy valid message without tabId', () => {
    const channel = new SafeBroadcastChannel('permit2-test')
    const callback = jest.fn()
    const unsubscribe = channel.subscribe(callback)

    MockBroadcastChannel.emit('permit2-test', {
      type: 'permit2Status',
      payload: {
        status: 'done',
        address: '0xabc',
        chainId: 1,
      },
    })
    expect(callback).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('should ignore malformed message and not throw', () => {
    const channel = new SafeBroadcastChannel('permit2-test')
    const callback = jest.fn()
    const unsubscribe = channel.subscribe(callback)

    const emitBadMessage = () =>
      MockBroadcastChannel.emit('permit2-test', {
        payload: {
          address: '0xabc',
        },
      })

    expect(emitBadMessage).not.toThrow()
    expect(callback).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('should process storage fallback message format', () => {
    ;(window as unknown as { BroadcastChannel?: typeof MockBroadcastChannel }).BroadcastChannel = undefined
    const channel = new SafeBroadcastChannel('permit2-test')
    const callback = jest.fn()
    const unsubscribe = channel.subscribe(callback)

    const storageEvent = new StorageEvent('storage', {
      key: 'permit2-test:3',
      newValue: JSON.stringify({
        type: 'permit2Status',
        payload: {
          status: 'idle',
          address: '0xdef',
          chainId: 1,
        },
      }),
    })

    window.dispatchEvent(storageEvent)
    expect(callback).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('should ignore same-tab messages', () => {
    const channel = new SafeBroadcastChannel('permit2-test')
    const callback = jest.fn()
    const unsubscribe = channel.subscribe(callback)

    channel.postMessage({
      type: 'permit2Status',
      payload: {
        status: 'running',
      },
    })

    expect(callback).not.toHaveBeenCalled()
    unsubscribe()
  })
})
