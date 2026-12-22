export enum ErrorCode {
  NETWORK_ERROR = 'NETWORK_ERROR',
  CONTRACT_ERROR = 'CONTRACT_ERROR',
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  CONFIG_ERROR = 'CONFIG_ERROR',
  DEPLOYMENT_ERROR = 'DEPLOYMENT_ERROR'
}

export interface ErrorDetails {
  [key: string]: unknown;
}

export class NodeDeploymentError extends Error {
  constructor(
    message: string,
    public readonly code: ErrorCode,
    public readonly details?: ErrorDetails,
    public readonly retryable: boolean = false
  ) {
    super(message);
    this.name = 'NodeDeploymentError';
  }
} 