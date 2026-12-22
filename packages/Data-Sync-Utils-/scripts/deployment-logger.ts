import { DeploymentLogger } from './types';

export class ConsoleDeploymentLogger implements DeploymentLogger {
  log(message: string): void {
    console.log(message);
  }

  error(message: string): void {
    console.error(message);
  }

  warn(message: string): void {
    console.warn(message);
  }

  success(message: string): void {
    console.log(`✅ ${message}`);
  }
} 