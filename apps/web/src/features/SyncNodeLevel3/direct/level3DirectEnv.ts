import { SYNCNODE_DELEGATE_CHAIN_ID } from 'features/SyncNodeDelegate/syncNodeDelegateEnv'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

/** Level 3 Direct4337 runs on the same chain as the other SyncNode flows (Sepolia). */
export const LEVEL3_DIRECT_CHAIN_ID = SYNCNODE_DELEGATE_CHAIN_ID

/**
 * Web switch of the Level 3 Direct4337 path; the backend (SYNCNODE_LEVEL3_DIRECT_ENABLED) and SyncNode
 * (LEVEL3_DIRECT4337_ENABLED) have their own. Off unless REACT_APP_SYNCNODE_LEVEL3_DIRECT is exactly `true`.
 */
export function isLevel3DirectEnabled(): boolean {
  return readReactAppEnvVar('REACT_APP_SYNCNODE_LEVEL3_DIRECT')?.trim() === 'true'
}
