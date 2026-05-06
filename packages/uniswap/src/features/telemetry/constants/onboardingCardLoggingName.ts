/**
 * Isolated enum so `constants/trace` (and chain types) can depend on it without importing
 * `telemetry/types.ts`, which pulls UI-heavy modules.
 */
export enum OnboardingCardLoggingName {
  FundWallet = 'fund_wallet',
  RecoveryBackup = 'recovery_backup',
  ClaimUnitag = 'claim_unitag',
  EnablePushNotifications = 'enable_push_notifications',
}
