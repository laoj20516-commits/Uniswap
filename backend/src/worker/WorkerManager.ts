import { getLogger } from '../utils/logger.js';
// @ts-ignore
import DashboardWorker from '../worker/dashboard.js';
// @ts-ignore
import MonitorWorker from '../worker/monitor.js';
// @ts-ignore
import SchedulerWorker from '../worker/scheduler.js';

export interface WorkerStatus {
  name: string;
  status: 'running' | 'stopped' | 'error';
  startTime?: Date;
  error?: string;
  stats?: any;
}

export class WorkerManager {
  private workers: Map<string, any> = new Map();
  private status: Map<string, WorkerStatus> = new Map();
  private isShuttingDown = false;

  constructor() {
    this.initializeStatus();
  }

  private initializeStatus() {
    this.status.set('dashboard', { name: 'Dashboard', status: 'stopped' });
    this.status.set('monitor', { name: 'Monitor', status: 'stopped' });
    this.status.set('scheduler', { name: 'Scheduler', status: 'stopped' });
  }

  async initialize(): Promise<void> {
    try {
      getLogger().info('Initializing worker manager...');

      // 启动监控面板
      await this.startDashboard();

      // 启动监控器
      await this.startMonitor();

      // 启动调度器
      await this.startScheduler();

      getLogger().info('All workers initialized successfully');
    } catch (error) {
      getLogger().error('Failed to initialize worker manager:', error);
      throw error;
    }
  }

  async startDashboard(): Promise<void> {
    try {
      if (this.workers.has('dashboard')) {
        getLogger().warn('Dashboard worker already running');
        return;
      }

      getLogger().info('Starting dashboard worker...');
      const dashboard = new DashboardWorker();
      this.workers.set('dashboard', dashboard);
      this.status.set('dashboard', {
        name: 'Dashboard',
        status: 'running',
        startTime: new Date()
      });

      getLogger().info('Dashboard worker started successfully');
    } catch (error) {
      getLogger().error('Failed to start dashboard worker:', error);
      this.status.set('dashboard', {
        name: 'Dashboard',
        status: 'error',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async startMonitor(): Promise<void> {
    try {
      if (this.workers.has('monitor')) {
        getLogger().warn('Monitor worker already running');
        return;
      }

      getLogger().info('Starting monitor worker...');
      const monitor = new MonitorWorker();
      this.workers.set('monitor', monitor);
      this.status.set('monitor', {
        name: 'Monitor',
        status: 'running',
        startTime: new Date()
      });

      getLogger().info('Monitor worker started successfully');
    } catch (error) {
      getLogger().error('Failed to start monitor worker:', error);
      this.status.set('monitor', {
        name: 'Monitor',
        status: 'error',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async startScheduler(): Promise<void> {
    try {
      if (this.workers.has('scheduler')) {
        getLogger().warn('Scheduler worker already running');
        return;
      }

      getLogger().info('Starting scheduler worker...');
      const scheduler = new SchedulerWorker();
      this.workers.set('scheduler', scheduler);
      this.status.set('scheduler', {
        name: 'Scheduler',
        status: 'running',
        startTime: new Date()
      });

      getLogger().info('Scheduler worker started successfully');
    } catch (error) {
      getLogger().error('Failed to start scheduler worker:', error);
      this.status.set('scheduler', {
        name: 'Scheduler',
        status: 'error',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async stopWorker(workerName: string): Promise<void> {
    try {
      const worker = this.workers.get(workerName);
      if (!worker) {
        getLogger().warn(`Worker ${workerName} not found`);
        return;
      }

      getLogger().info(`Stopping ${workerName} worker...`);
      
      if (worker.shutdown) {
        await worker.shutdown();
      } else if (worker.stop) {
        await worker.stop();
      } else if (worker.close) {
        await worker.close();
      }

      this.workers.delete(workerName);
      this.status.set(workerName, {
        name: this.status.get(workerName)?.name || workerName,
        status: 'stopped'
      });

      getLogger().info(`${workerName} worker stopped successfully`);
    } catch (error) {
      getLogger().error(`Failed to stop ${workerName} worker:`, error);
      this.status.set(workerName, {
        name: this.status.get(workerName)?.name || workerName,
        status: 'error',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  async restartWorker(workerName: string): Promise<void> {
    try {
      getLogger().info(`Restarting ${workerName} worker...`);
      
      await this.stopWorker(workerName);
      await new Promise(resolve => setTimeout(resolve, 1000)); // 等待1秒
      
      switch (workerName) {
        case 'dashboard':
          await this.startDashboard();
          break;
        case 'monitor':
          await this.startMonitor();
          break;
        case 'scheduler':
          await this.startScheduler();
          break;
        default:
          throw new Error(`Unknown worker: ${workerName}`);
      }

      getLogger().info(`${workerName} worker restarted successfully`);
    } catch (error) {
      getLogger().error(`Failed to restart ${workerName} worker:`, error);
      throw error;
    }
  }

  getWorkerStatus(workerName?: string): WorkerStatus | Map<string, WorkerStatus> {
    if (workerName) {
      return this.status.get(workerName) || {
        name: workerName,
        status: 'stopped'
      };
    }
    return this.status;
  }

  getWorkerStats(workerName: string): any {
    const worker = this.workers.get(workerName);
    if (!worker) {
      return null;
    }

    try {
      if (worker.getStats) {
        return worker.getStats();
      }
      return null;
    } catch (error) {
      getLogger().error(`Failed to get stats for ${workerName}:`, error);
      return null;
    }
  }

  getAllWorkerStats(): Record<string, any> {
    const stats: Record<string, any> = {};
    
    for (const [name, worker] of this.workers) {
      try {
        if (worker.getStats) {
          stats[name] = worker.getStats();
        }
      } catch (error) {
        getLogger().error(`Failed to get stats for ${name}:`, error);
        stats[name] = { error: 'Failed to get stats' };
      }
    }

    return stats;
  }

  isWorkerRunning(workerName: string): boolean {
    return this.workers.has(workerName) && 
           this.status.get(workerName)?.status === 'running';
  }

  getRunningWorkers(): string[] {
    return Array.from(this.workers.keys()).filter(name => 
      this.isWorkerRunning(name)
    );
  }

  async shutdown(): Promise<void> {
    if (this.isShuttingDown) {
      getLogger().warn('Worker manager already shutting down');
      return;
    }

    this.isShuttingDown = true;
    getLogger().info('Shutting down worker manager...');

    const shutdownPromises: Promise<void>[] = [];

    // 并行关闭所有工作进程
    for (const [name, worker] of this.workers) {
      shutdownPromises.push(
        this.stopWorker(name).catch(error => {
          getLogger().error(`Error stopping ${name} worker:`, error);
          return undefined;
        }) as Promise<void>
      );
    }

    // 等待所有工作进程关闭
    await Promise.all(shutdownPromises);

    this.workers.clear();
    this.isShuttingDown = false;
    getLogger().info('Worker manager shutdown completed');
  }

  // 健康检查
  async healthCheck(): Promise<{ status: 'healthy' | 'unhealthy'; details: any }> {
    const details: any = {};
    let isHealthy = true;

    for (const [name, status] of this.status) {
      details[name] = {
        status: status.status,
        startTime: status.startTime,
        error: status.error
      };

      if (status.status === 'error') {
        isHealthy = false;
      }
    }

    return {
      status: isHealthy ? 'healthy' : 'unhealthy',
      details
    };
  }

  // 获取工作进程管理器统计信息
  getManagerStats(): any {
    return {
      totalWorkers: this.workers.size,
      runningWorkers: this.getRunningWorkers().length,
      workerStatus: Object.fromEntries(this.status),
      isShuttingDown: this.isShuttingDown
    };
  }
} 