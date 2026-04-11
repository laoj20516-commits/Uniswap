/** Split from simulation-provider to avoid circular imports (routers ↔ providers). */
export enum SimulationStatus {
  NotSupported = 0,
  Failed = 1,
  Succeeded = 2,
  InsufficientBalance = 3,
  NotApproved = 4,
  SystemDown = 5,
  SlippageTooLow = 6,
  TransferFromFailed = 7,
}
