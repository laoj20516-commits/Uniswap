import {useMemo} from 'react'
import {useMachine} from '@xstate/react'
import {sessionMachine} from '../../src/lib/session-machine'
import {NETWORKS, type NetworkId} from '../../src/lib/network'
import {createMockAccount, mockSignTransaction} from '../../src/lib/mock-wallet'
import {BROADCAST_ENABLED, getWalletMode} from '../../src/lib/modes'
import {describeTl02ForUi} from '../../src/lib/tronlink-core-bridge'
import {describeAdaptersForUi, getConnectSurfaceStatus} from '../../src/lib/adapters'
import type {ApprovalRequest} from '../../src/lib/schemas'

export function PopupApp() {
  const [state, send] = useMachine(sessionMachine)
  const mode = getWalletMode()
  const account = useMemo(
    () => createMockAccount(state.context.network),
    [state.context.network],
  )
  const adapters = useMemo(() => getConnectSurfaceStatus(), [])
  const tl02 = describeTl02ForUi()
  const coreNote = tl02.ok ? tl02.note : `TL02 unavailable: ${tl02.reason}`

  const pending = state.context.pending

  function requestDemoTx() {
    const request: ApprovalRequest = {
      id: `req-${Date.now()}`,
      kind: 'signTransaction',
      origin: 'lab://syncnode-demo',
      network: state.context.network,
      summary: 'Mock TRX transfer preview (no broadcast)',
      riskNotes: [
        'Mock mode — not a production signature',
        'BROADCAST_ENABLED=false',
        'Does not replace DeviceApproval / holder approval',
      ],
      payloadPreview: {
        to: 'TDemoRecipient111111111111111111111',
        amountSun: '1000000',
        mock: true,
      },
    }
    send({type: 'REQUEST_APPROVAL', request})
  }

  function requestConnect() {
    const request: ApprovalRequest = {
      id: `conn-${Date.now()}`,
      kind: 'connect',
      origin: 'lab://dapp-demo',
      network: state.context.network,
      summary: 'DApp connection request (mock)',
      riskNotes: ['Approve only grants mock session in this build'],
    }
    send({type: 'REQUEST_APPROVAL', request})
  }

  const txPreview =
    pending?.payloadPreview != null
      ? mockSignTransaction(pending.payloadPreview)
      : null

  return (
    <div className="app" data-testid="syncnode-wallet-popup">
      <div>
        <div className="brand">SyncNode Wallet</div>
        <p className="tagline">独立扩展前端 · 非 TronLink · 默认 Mock</p>
      </div>

      <div className="panel">
        <div className="row">
          <label>模式</label>
          <span className={`badge ${mode === 'MOCK' ? 'mock' : 'warn'}`}>{mode}</span>
        </div>
        <div className="row">
          <label>广播</label>
          <span className="badge">{BROADCAST_ENABLED ? 'ON' : 'OFF'}</span>
        </div>
        <div className="row">
          <label>网络</label>
          <select
            data-testid="network-select"
            value={state.context.network}
            onChange={(e) =>
              send({type: 'SET_NETWORK', network: e.target.value as NetworkId})
            }
          >
            {(Object.keys(NETWORKS) as NetworkId[]).map((id) => (
              <option key={id} value={id}>
                {NETWORKS[id].label}
              </option>
            ))}
          </select>
        </div>
        <div className="row">
          <label>账户</label>
          <span className="addr" data-testid="account-address">
            {account.address}
          </span>
        </div>
        <div className="row">
          <label>连接</label>
          <span data-testid="connected-flag">
            {state.context.connected ? 'connected' : 'disconnected'}
          </span>
        </div>
      </div>

      {pending ? (
        <div className="panel" data-testid="approval-panel">
          <strong>授权确认</strong>
          <p className="tagline">{pending.summary}</p>
          <p className="tagline">来源：{pending.origin}</p>
          <ul>
            {pending.riskNotes.map((n) => (
              <li key={n} className="foot">
                {n}
              </li>
            ))}
          </ul>
          {txPreview ? (
            <div className="preview" data-testid="tx-preview">
              {JSON.stringify(txPreview, null, 2)}
            </div>
          ) : null}
          <div className="actions">
            <button
              type="button"
              className="danger"
              data-testid="reject-btn"
              onClick={() => send({type: 'REJECT'})}
            >
              拒绝
            </button>
            <button
              type="button"
              className="primary"
              data-testid="approve-btn"
              onClick={() => send({type: 'APPROVE'})}
            >
              批准（Mock）
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button type="button" className="ghost" data-testid="connect-btn" onClick={requestConnect}>
            请求连接
          </button>
          <button type="button" className="primary" data-testid="tx-btn" onClick={requestDemoTx}>
            交易预览
          </button>
        </div>
      )}

      {state.context.lastDecision ? (
        <div className="panel foot" data-testid="last-decision">
          最近决策：{state.context.lastDecision.decision} · broadcastAttempted=
          {String(state.context.lastDecision.broadcastAttempted)}
        </div>
      ) : null}

      <div className="panel foot">
        <div>TL02：{coreNote}</div>
        <div>{describeAdaptersForUi(adapters)}</div>
        <div>FINAL_RELEASE=BLOCKED · 前端≠真实签名授权</div>
      </div>
    </div>
  )
}
