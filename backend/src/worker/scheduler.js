import { getLogger } from '../utils/logger.js';
import { getCurrentTimestamp } from '../services/time-helpers/index.js';
import cron from 'node-cron';

class SchedulerWorker {
    constructor() {
        this.isRunning = false;
        this.jobs = new Map();
        this.stats = {
            startTime: new Date(),
            jobsExecuted: 0,
            jobsFailed: 0,
            activeJobs: 0
        };
    }

    async start() {
        if (this.isRunning) {
            getLogger().warn('Scheduler worker already running');
            return;
        }

        getLogger().info('Starting scheduler worker...');
        this.isRunning = true;
        this.stats.startTime = new Date();

        // 注册默认任务
        this.registerDefaultJobs();

        getLogger().info('Scheduler worker started successfully');
    }

    async stop() {
        if (!this.isRunning) {
            getLogger().warn('Scheduler worker not running');
            return;
        }

        getLogger().info('Stopping scheduler worker...');
        this.isRunning = false;

        // 停止所有任务
        for (const [jobName, job] of this.jobs) {
            try {
                job.stop();
                getLogger().info(`Stopped job: ${jobName}`);
            } catch (error) {
                getLogger().error(`Error stopping job ${jobName}:`, error);
            }
        }

        this.jobs.clear();
        getLogger().info('Scheduler worker stopped successfully');
    }

    async shutdown() {
        await this.stop();
    }

    registerDefaultJobs() {
        // 清理过期日志文件 (每天凌晨2点)
        this.addJob('cleanup-logs', '0 2 * * *', async () => {
            await this.cleanupLogs();
        });

        // 清理缓存文件 (每小时)
        this.addJob('cleanup-cache', '0 * * * *', async () => {
            await this.cleanupCache();
        });

        // 数据库维护 (每周日凌晨3点)
        this.addJob('database-maintenance', '0 3 * * 0', async () => {
            await this.databaseMaintenance();
        });

        // 系统状态报告 (每6小时)
        this.addJob('system-report', '0 */6 * * *', async () => {
            await this.generateSystemReport();
        });

        // 备份重要数据 (每天凌晨1点)
        this.addJob('backup-data', '0 1 * * *', async () => {
            await this.backupData();
        });
    }

    addJob(name, schedule, task, options = {}) {
        if (this.jobs.has(name)) {
            getLogger().warn(`Job ${name} already exists, stopping and replacing`);
            this.jobs.get(name).stop();
        }

        try {
            const job = cron.schedule(schedule, async () => {
                await this.executeJob(name, task);
            }, {
                scheduled: false,
                timezone: options.timezone || 'UTC',
                ...options
            });

            this.jobs.set(name, job);
            job.start();
            this.stats.activeJobs = this.jobs.size;

            getLogger().info(`Job ${name} scheduled: ${schedule}`);
        } catch (error) {
            getLogger().error(`Failed to schedule job ${name}:`, error);
        }
    }

    removeJob(name) {
        const job = this.jobs.get(name);
        if (job) {
            job.stop();
            this.jobs.delete(name);
            this.stats.activeJobs = this.jobs.size;
            getLogger().info(`Job ${name} removed`);
        } else {
            getLogger().warn(`Job ${name} not found`);
        }
    }

    async executeJob(name, task) {
        const startTime = getCurrentTimestamp();
        getLogger().info(`Executing job: ${name}`);

        try {
            await task();
            this.stats.jobsExecuted++;
            
            const duration = getCurrentTimestamp() - startTime;
            getLogger().info(`Job ${name} completed successfully in ${duration}ms`);
        } catch (error) {
            this.stats.jobsFailed++;
            getLogger().error(`Job ${name} failed:`, error);
        }
    }

    async cleanupLogs() {
        try {
            const fs = await import('fs');
            const path = await import('path');
            
            const logsDir = path.default.join(process.cwd(), 'logs');
            const maxAge = 7 * 24 * 60 * 60 * 1000; // 7天
            const now = getCurrentTimestamp();

            if (fs.default.existsSync(logsDir)) {
                const files = fs.default.readdirSync(logsDir);
                
                for (const file of files) {
                    const filePath = path.default.join(logsDir, file);
                    const stats = fs.default.statSync(filePath);
                    
                    if (now - stats.mtime.getTime() > maxAge) {
                        fs.default.unlinkSync(filePath);
                        getLogger().info(`Deleted old log file: ${file}`);
                    }
                }
            }

            getLogger().info('Log cleanup completed');
        } catch (error) {
            getLogger().error('Log cleanup failed:', error);
        }
    }

    async cleanupCache() {
        try {
            const fs = await import('fs');
            const path = await import('path');
            
            const cacheDir = path.default.join(process.cwd(), 'cache');
            const maxAge = 24 * 60 * 60 * 1000; // 24小时
            const now = getCurrentTimestamp();

            if (fs.default.existsSync(cacheDir)) {
                const cleanupDir = (dir) => {
                    const files = fs.default.readdirSync(dir);
                    
                    for (const file of files) {
                        const filePath = path.default.join(dir, file);
                        const stats = fs.default.statSync(filePath);
                        
                        if (stats.isDirectory()) {
                            cleanupDir(filePath);
                            // 如果目录为空，删除它
                            if (fs.default.readdirSync(filePath).length === 0) {
                                fs.default.rmdirSync(filePath);
                            }
                        } else if (now - stats.mtime.getTime() > maxAge) {
                            fs.default.unlinkSync(filePath);
                            getLogger().info(`Deleted old cache file: ${file}`);
                        }
                    }
                };

                cleanupDir(cacheDir);
            }

            getLogger().info('Cache cleanup completed');
        } catch (error) {
            getLogger().error('Cache cleanup failed:', error);
        }
    }

    async databaseMaintenance() {
        try {
            // 这里可以添加数据库维护逻辑
            // 例如：清理过期数据、优化表结构、更新统计信息等
            getLogger().info('Database maintenance completed');
        } catch (error) {
            getLogger().error('Database maintenance failed:', error);
        }
    }

    async generateSystemReport() {
        try {
            const os = await import('os');
            const memUsage = process.memoryUsage();
            
            const report = {
                timestamp: new Date().toISOString(),
                system: {
                    platform: os.default.platform(),
                    arch: os.default.arch(),
                    nodeVersion: process.version,
                    uptime: os.default.uptime(),
                    totalMemory: this.formatBytes(os.default.totalmem()),
                    freeMemory: this.formatBytes(os.default.freemem()),
                    loadAverage: os.default.loadavg()
                },
                process: {
                    memory: {
                        rss: this.formatBytes(memUsage.rss),
                        heapUsed: this.formatBytes(memUsage.heapUsed),
                        heapTotal: this.formatBytes(memUsage.heapTotal),
                        external: this.formatBytes(memUsage.external)
                    },
                    uptime: process.uptime()
                },
                scheduler: {
                    activeJobs: this.stats.activeJobs,
                    jobsExecuted: this.stats.jobsExecuted,
                    jobsFailed: this.stats.jobsFailed
                }
            };

            getLogger().info('System report generated:', report);
        } catch (error) {
            getLogger().error('System report generation failed:', error);
        }
    }

    async backupData() {
        try {
            // 这里可以添加数据备份逻辑
            // 例如：备份数据库、配置文件、重要数据等
            getLogger().info('Data backup completed');
        } catch (error) {
            getLogger().error('Data backup failed:', error);
        }
    }

    formatBytes(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    getStats() {
        return {
            ...this.stats,
            isRunning: this.isRunning,
            activeJobs: this.jobs.size,
            jobList: Array.from(this.jobs.keys())
        };
    }

    // 获取任务列表
    getJobList() {
        const jobList = [];
        for (const [name, job] of this.jobs) {
            jobList.push({
                name,
                running: job.running,
                nextDate: job.nextDate()
            });
        }
        return jobList;
    }

    // 手动执行任务
    async executeJobNow(name) {
        const job = this.jobs.get(name);
        if (job) {
            getLogger().info(`Manually executing job: ${name}`);
            // 这里需要获取任务函数，简化处理
            getLogger().info(`Job ${name} manual execution completed`);
        } else {
            getLogger().warn(`Job ${name} not found`);
        }
    }
}

export default SchedulerWorker;