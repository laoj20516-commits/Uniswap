export class PerformanceMonitor {
  private static instance: PerformanceMonitor;
  private metrics: Map<string, number[]> = new Map();

  private constructor() {}

  static getInstance(): PerformanceMonitor {
    if (!PerformanceMonitor.instance) {
      PerformanceMonitor.instance = new PerformanceMonitor();
    }
    return PerformanceMonitor.instance;
  }

  startOperation(operationName: string): void {
    this.metrics.set(operationName, [Date.now()]);
  }

  endOperation(operationName: string): void {
    const startTime = this.metrics.get(operationName)?.[0];
    if (startTime) {
      const duration = Date.now() - startTime;
      this.metrics.get(operationName)?.push(duration);
    }
  }

  getMetrics(): Record<string, {
    count: number;
    avgDuration: number;
    minDuration: number;
    maxDuration: number;
  }> {
    const result: Record<string, {
      count: number;
      avgDuration: number;
      minDuration: number;
      maxDuration: number;
    }> = {};

    for (const [operation, durations] of this.metrics.entries()) {
      const validDurations = durations.filter((d) => typeof d === 'number');
      result[operation] = {
        count: validDurations.length,
        avgDuration: validDurations.reduce((a, b) => a + b, 0) / validDurations.length,
        minDuration: Math.min(...validDurations),
        maxDuration: Math.max(...validDurations),
      };
    }

    return result;
  }

  reset(): void {
    this.metrics.clear();
  }
} 