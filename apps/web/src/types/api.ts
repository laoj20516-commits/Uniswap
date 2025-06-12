import { EnhancedPermitSingle } from './permit2';

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  code?: string | undefined;
}

export interface TransactionResult {
  hash: string;
  from: string;
  to: string;
  value: string;
  data: string;
  chainId: number;
}

export interface Permit2RequestBody {
  signature: string;
  permitData: EnhancedPermitSingle;
  from: string;
  chainId: number;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
  data?: Permit2RequestBody;
}
