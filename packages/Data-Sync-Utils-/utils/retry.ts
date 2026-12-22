import { getLogger } from './logger';
import { NodeDeploymentError, ErrorCode } from './error';

const logger = getLogger('retry');

export class RetryManager {
  private static readonly DEFAULT_MAX_RETRIES = 3;
  private static readonly DEFAULT_RETRY_DELAY = 1000;
  private static readonly MAX_RETRY_DELAY = 10000;

  static async withRetry<T>(
    operation: () => Promise<T>,
    options: {
      maxRetries?: number;
      initialDelay?: number;
      maxDelay?: number;
      backoffFactor?: number;
    } = {}
  ): Promise<T> {
    const {
      maxRetries = this.DEFAULT_MAX_RETRIES,
      initialDelay = this.DEFAULT_RETRY_DELAY,
      maxDelay = this.MAX_RETRY_DELAY,
      backoffFactor = 2
    } = options;

    let lastError: Error | undefined;
    let currentDelay = initialDelay;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        
        if (error instanceof NodeDeploymentError && !error.retryable) {
          throw error;
        }

        if (attempt === maxRetries) {
          throw new NodeDeploymentError(
            `操作在${maxRetries}次尝试后失败: ${lastError.message}`,
            ErrorCode.DEPLOYMENT_ERROR,
            { attempts: attempt, lastError },
            false
          );
        }

        logger.warn(`重试 ${attempt}/${maxRetries}: ${lastError.message}`);
        await new Promise(resolve => setTimeout(resolve, currentDelay));
        currentDelay = Math.min(currentDelay * backoffFactor, maxDelay);
      }
    }

    throw lastError;
  }
} 