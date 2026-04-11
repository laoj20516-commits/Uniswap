import { getLogger } from '../utils/logger.js';
import { getCurrentTimestamp } from '../services/time-helpers/index.js';
import os from 'os';
import fs from 'fs';
import path from 'path';

class MonitorWorker {
    constructor() {
        this.isRunning = false;
        this.monitoringInterval = null;
        this.alertThresholds = {
            cpu: 80, // CPU 使用率阈值
            memory: 85, // 内存使用率阈值
            disk: 90, // 磁盘使用率阈值
            errorRate: 5 // 错误率阈值 (%)
        };
        this.stats = {
            startTime: new Date(),
            checks: 0,
            alerts: 0,
            lastCheck: null
        };
    }

    async start() {
        if (this.isRunning) {
            getLogger().warn('Monitor worker already running');
            return;
        }

        getLogger().info('Starting monitor worker...');
        this.isRunning = true;
        this.stats.startTime = new Date();

        // 启动监控循环
        this.monitoringInterval = setInterval(() => {
            this.performHealthCheck();
        }, 30000); // 每30秒检查一次

        getLogger().info('Monitor worker started successfully');
    }

    async stop() {
        if (!this.isRunning) {
            getLogger().warn('Monitor worker not running');
            return;
        }

        getLogger().info('Stopping monitor worker...');
        this.isRunning = false;

        if (this.monitoringInterval) {
            clearInterval(this.monitoringInterval);
            this.monitoringInterval = null;
        }

        getLogger().info('Monitor worker stopped successfully');
    }

    async shutdown() {
        await this.stop();
    }

    async performHealthCheck() {
        try {
            this.stats.checks++;
            this.stats.lastCheck = new Date();

            const checks = await Promise.all([
                this.checkCPUUsage(),
                this.checkMemoryUsage(),
                this.checkDiskUsage(),
                this.checkErrorRate()
            ]);

            const alerts = checks.filter(check => check.alert);
            
            if (alerts.length > 0) {
                this.stats.alerts += alerts.length;
                this.handleAlerts(alerts);
            }

            getLogger().debug('Health check completed', {
                checks: this.stats.checks,
                alerts: alerts.length,
                timestamp: this.stats.lastCheck
            });

        } catch (error) {
            getLogger().error('Health check failed:', error);
            this.stats.alerts++;
        }
    }

    async checkCPUUsage() {
        const cpus = os.cpus();
        let totalIdle = 0;
        let totalTick = 0;

        cpus.forEach(cpu => {
            for (const type in cpu.times) {
                totalTick += cpu.times[type];
            }
            totalIdle += cpu.times.idle;
        });

        const idle = totalIdle / cpus.length;
        const total = totalTick / cpus.length;
        const usage = 100 - (100 * idle / total);

        return {
            type: 'cpu',
            value: usage,
            alert: usage > this.alertThresholds.cpu,
            message: `CPU usage: ${usage.toFixed(2)}%`
        };
    }

    async checkMemoryUsage() {
        const memUsage = process.memoryUsage();
        const totalMem = os.totalmem();
        const freeMem = os.freemem();
        const usage = ((totalMem - freeMem) / totalMem) * 100;

        return {
            type: 'memory',
            value: usage,
            alert: usage > this.alertThresholds.memory,
            message: `Memory usage: ${usage.toFixed(2)}% (${this.formatBytes(memUsage.heapUsed)}/${this.formatBytes(memUsage.heapTotal)})`
        };
    }

    async checkDiskUsage() {
        // 简化版本，实际生产环境可能需要使用 fs.statfs 或其他方法
        try {
            // 检查当前工作目录所在磁盘
            const stats = fs.statSync(process.cwd());
            const diskUsage = 0; // 这里需要实际实现磁盘使用率检查
            
            return {
                type: 'disk',
                value: diskUsage,
                alert: diskUsage > this.alertThresholds.disk,
                message: `Disk usage: ${diskUsage.toFixed(2)}%`
            };
        } catch (error) {
            getLogger().warn('Disk usage check failed:', error);
            return {
                type: 'disk',
                value: 0,
                alert: false,
                message: 'Disk usage check failed'
            };
        }
    }

    async checkErrorRate() {
        // 这里可以从日志文件或内存中统计错误率
        // 简化版本，返回0
        const errorRate = 0;
        
        return {
            type: 'error_rate',
            value: errorRate,
            alert: errorRate > this.alertThresholds.errorRate,
            message: `Error rate: ${errorRate.toFixed(2)}%`
        };
    }

    handleAlerts(alerts) {
        alerts.forEach(alert => {
            getLogger().warn('System alert:', {
                type: alert.type,
                value: alert.value,
                message: alert.message,
                timestamp: new Date().toISOString()
            });

            // 这里可以添加告警通知逻辑
            // 例如：发送邮件、Slack 消息、钉钉通知等
            this.sendAlertNotification(alert);
        });
    }

    sendAlertNotification(alert) {
        // 实现告警通知逻辑
        // 例如：发送邮件、Slack、钉钉等
        getLogger().info('Sending alert notification:', alert);
        
        // 示例：发送到 Slack
        // this.sendSlackAlert(alert);
        
        // 示例：发送邮件
        // this.sendEmailAlert(alert);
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
            alertThresholds: this.alertThresholds,
            uptime: this.isRunning ? getCurrentTimestamp() - this.stats.startTime.getTime() : 0
        };
    }

    // 设置告警阈值
    setAlertThreshold(type, value) {
        if (this.alertThresholds.hasOwnProperty(type)) {
            this.alertThresholds[type] = value;
            getLogger().info(`Alert threshold updated: ${type} = ${value}`);
        } else {
            getLogger().warn(`Unknown alert threshold type: ${type}`);
        }
    }

    // 获取当前系统状态
    getSystemStatus() {
        const memUsage = process.memoryUsage();
        const cpus = os.cpus();
        
        return {
            platform: os.platform(),
            arch: os.arch(),
            nodeVersion: process.version,
            uptime: os.uptime(),
            totalMemory: this.formatBytes(os.totalmem()),
            freeMemory: this.formatBytes(os.freemem()),
            heapUsed: this.formatBytes(memUsage.heapUsed),
            heapTotal: this.formatBytes(memUsage.heapTotal),
            cpuCount: cpus.length,
            loadAverage: os.loadavg()
        };
    }
}

export default MonitorWorker; 