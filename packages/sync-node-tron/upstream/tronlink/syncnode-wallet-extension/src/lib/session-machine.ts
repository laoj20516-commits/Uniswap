import {assign, setup} from 'xstate'
import type {ApprovalRequest, ApprovalDecision} from './schemas'
import type {NetworkId} from './network'
import {DEFAULT_NETWORK} from './network'
import {getWalletMode, type WalletMode} from './modes'

export type SessionContext = {
  mode: WalletMode
  network: NetworkId
  pending: ApprovalRequest | null
  lastDecision: ApprovalDecision | null
  connected: boolean
}

export const sessionMachine = setup({
  types: {
    context: {} as SessionContext,
    events: {} as
      | {type: 'SET_NETWORK'; network: NetworkId}
      | {type: 'REQUEST_APPROVAL'; request: ApprovalRequest}
      | {type: 'APPROVE'}
      | {type: 'REJECT'}
      | {type: 'DISCONNECT'},
  },
}).createMachine({
  id: 'syncnodeWalletSession',
  initial: 'idle',
  context: {
    mode: getWalletMode(),
    network: DEFAULT_NETWORK,
    pending: null,
    lastDecision: null,
    connected: false,
  },
  states: {
    idle: {
      on: {
        SET_NETWORK: {
          actions: assign(({event}) => ({network: event.network})),
        },
        REQUEST_APPROVAL: {
          target: 'awaitingApproval',
          actions: assign(({event}) => ({pending: event.request})),
        },
      },
    },
    awaitingApproval: {
      on: {
        APPROVE: {
          target: 'idle',
          actions: assign(({context}) => {
            if (!context.pending) return {}
            const decision: ApprovalDecision = {
              requestId: context.pending.id,
              decision: 'approve',
              decidedAt: new Date().toISOString(),
              mode: context.mode,
              broadcastAttempted: false,
            }
            return {
              pending: null,
              lastDecision: decision,
              connected: context.pending.kind === 'connect' ? true : context.connected,
            }
          }),
        },
        REJECT: {
          target: 'idle',
          actions: assign(({context}) => {
            if (!context.pending) return {}
            const decision: ApprovalDecision = {
              requestId: context.pending.id,
              decision: 'reject',
              decidedAt: new Date().toISOString(),
              mode: context.mode,
              broadcastAttempted: false,
            }
            return {pending: null, lastDecision: decision}
          }),
        },
      },
    },
  },
  on: {
    DISCONNECT: {
      actions: assign({connected: false, pending: null}),
    },
  },
})
