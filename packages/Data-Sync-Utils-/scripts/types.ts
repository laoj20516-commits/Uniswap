export type Environment = 'development' | 'testnet' | 'mainnet';

export interface DeploymentLogger {
  log(message: string): void;
  error(message: string): void;
  warn(message: string): void;
  success(message: string): void;
} 