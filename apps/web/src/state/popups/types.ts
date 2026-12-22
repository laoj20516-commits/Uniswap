export enum PopupType {
  Error = 'ERROR',
  Transaction = 'TRANSACTION',
}

export type PopupContent =
  | { type: PopupType.Error; error: string }
  | { type: PopupType.Transaction; hash: string }
