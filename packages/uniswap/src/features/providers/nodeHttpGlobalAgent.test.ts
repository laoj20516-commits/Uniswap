import { Agent as UndiciAgent, getGlobalDispatcher } from 'undici'
import {
  disableNodeHttpGlobalAgentKeepAlive,
  isNodeHttpGlobalAgentKeepAliveDisabled,
} from 'uniswap/src/features/providers/nodeHttpGlobalAgent.node'

describe('nodeHttpGlobalAgent.node', () => {
  it('should replace Node global agents with keepAlive:false via AgentOptions', () => {
    disableNodeHttpGlobalAgentKeepAlive()
    expect(isNodeHttpGlobalAgentKeepAliveDisabled()).toBe(true)
  })

  it('should be idempotent when called more than once', () => {
    disableNodeHttpGlobalAgentKeepAlive()
    disableNodeHttpGlobalAgentKeepAlive()
    expect(isNodeHttpGlobalAgentKeepAliveDisabled()).toBe(true)
  })

  it('should set undici Agent as the global dispatcher via setGlobalDispatcher', () => {
    disableNodeHttpGlobalAgentKeepAlive()
    expect(getGlobalDispatcher()).toBeInstanceOf(UndiciAgent)
  })
})
