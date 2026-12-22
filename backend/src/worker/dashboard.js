import express from 'express';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { getLogger } from '../utils/logger.js';
import { getCurrentTimestamp } from '../services/time-helpers/index.js';
import { getBackendWorkerDir } from '../utils/runtimePaths.js';

class DashboardWorker {
    constructor() {
        this.app = express();
        this.port = process.env.DASHBOARD_PORT || 4001;
        this.stats = {
            startTime: new Date(),
            requests: 0,
            errors: 0,
            avgResponseTime: 0,
            memoryUsage: {},
            cpuUsage: 0,
            activeConnections: 0
        };
        
        this.setupRoutes();
        this.startMonitoring();

        // 保存服务器实例以便后续关闭
        this.server = this.app.listen(this.port, () => {
            getLogger().info(`监控面板启动成功，访问地址: http://localhost:${this.port}`);
        });
    }

    setupRoutes() {
        // 自动统计请求&响应时间&活跃连接
        this.app.use((req, res, next) => {
            const start = getCurrentTimestamp();
            this.stats.activeConnections++;
            res.on('finish', () => {
                const responseTime = getCurrentTimestamp() - start;
                this.updateRequestStats(responseTime, res.statusCode >= 400);
                this.stats.activeConnections--;
            });
            next();
        });

        // 静态文件服务
        this.app.use('/static', express.static(path.join(getBackendWorkerDir(), 'dashboard')));

        // API 路由
        this.app.get('/api/stats', (req, res) => {
            res.json(this.getStats());
        });

        this.app.get('/api/health', (req, res) => {
            res.json(this.getHealthStatus());
        });

        this.app.get('/api/logs', (req, res) => {
            const lines = parseInt(req.query.lines) || 100;
            this.getRecentLogs(lines, (logs) => {
                res.json({ logs });
            });
        });

        // 主页面
        this.app.get('/', (req, res) => {
            res.send(this.getDashboardHTML());
        });

        // 错误处理
        this.app.use((err, req, res, next) => {
            getLogger().error('Dashboard error:', err);
            res.status(500).json({ error: 'Internal server error' });
        });
    }

    getStats() {
        const memUsage = process.memoryUsage();
        const uptime = process.uptime();

        return {
            ...this.stats,
            memoryUsage: {
                rss: this.formatBytes(memUsage.rss),
                heapUsed: this.formatBytes(memUsage.heapUsed),
                heapTotal: this.formatBytes(memUsage.heapTotal),
                external: this.formatBytes(memUsage.external)
            },
            uptime: this.formatUptime(uptime),
            cpuUsage: this.stats.cpuUsage.toFixed(2) + '%',
            systemInfo: {
                platform: os.platform(),
                arch: os.arch(),
                nodeVersion: process.version,
                totalMemory: this.formatBytes(os.totalmem()),
                freeMemory: this.formatBytes(os.freemem()),
                loadAverage: os.loadavg()
            }
        };
    }

    getHealthStatus() {
        const memUsage = process.memoryUsage();
        const memPercent = (memUsage.heapUsed / memUsage.heapTotal) * 100;

        return {
            status: 'healthy',
            timestamp: new Date().toISOString(),
            checks: {
                memory: {
                    status: memPercent < 90 ? 'healthy' : 'warning',
                    value: memPercent.toFixed(2) + '%'
                },
                uptime: {
                    status: process.uptime() > 300 ? 'healthy' : 'warning',
                    value: this.formatUptime(process.uptime())
                },
                errors: {
                    status: this.stats.errors < 100 ? 'healthy' : 'warning',
                    value: this.stats.errors
                }
            }
        };
    }

    getRecentLogs(lines, callback) {
        const logPath = path.join(process.cwd(), 'logs', 'combined.log');
        if (!fs.existsSync(logPath)) {
            callback([]);
            return;
        }

        try {
            const content = fs.readFileSync(logPath, 'utf8');
            const logLines = content.split('\n').filter(line => line.trim());
            const recentLogs = logLines.slice(-lines).map(line => {
                try {
                    return JSON.parse(line);
                } catch {
                    return { message: line, timestamp: new Date().toISOString() };
                }
            });
            callback(recentLogs);
        } catch (error) {
            getLogger().error('Error reading logs:', error);
            callback([]);
        }
    }

    formatBytes(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    formatUptime(seconds) {
        const days = Math.floor(seconds / 86400);
        const hours = Math.floor((seconds % 86400) / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);

        if (days > 0) return `${days}d ${hours}h ${minutes}m`;
        if (hours > 0) return `${hours}h ${minutes}m`;
        if (minutes > 0) return `${minutes}m ${secs}s`;
        return `${secs}s`;
    }

    getDashboardHTML() {
        return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Uniswap 后端监控面板</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); min-height: 100vh; color: #333; }
        .container { max-width: 1200px; margin: 0 auto; padding: 20px; }
        .header { text-align: center; margin-bottom: 30px; color: white; }
        .header h1 { font-size: 2.5rem; margin-bottom: 10px; text-shadow: 2px 2px 4px rgba(0,0,0,0.3); }
        .header p { font-size: 1.1rem; opacity: 0.9; }
        .dashboard-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px; margin-bottom: 30px; }
        .card { background: white; border-radius: 12px; padding: 20px; box-shadow: 0 8px 32px rgba(0,0,0,0.1); backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,0.2); }
        .card h3 { color: #667eea; margin-bottom: 15px; font-size: 1.2rem; display: flex; align-items: center; gap: 8px; }
        .metric { display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid #f0f0f0; }
        .metric:last-child { border-bottom: none; }
        .metric-label { font-weight: 500; color: #666; }
        .metric-value { font-weight: 600; color: #333; }
        .status-healthy { color: #10b981; }
        .status-warning { color: #f59e0b; }
        .status-error { color: #ef4444; }
        .logs-container { background: white; border-radius: 12px; padding: 20px; box-shadow: 0 8px 32px rgba(0,0,0,0.1); max-height: 400px; overflow-y: auto; }
        .log-entry { padding: 8px 0; border-bottom: 1px solid #f0f0f0; font-family: 'Monaco', 'Menlo', monospace; font-size: 0.9rem; }
        .log-entry:last-child { border-bottom: none; }
        .log-timestamp { color: #666; font-size: 0.8rem; }
        .log-level-info { color: #3b82f6; }
        .log-level-warn { color: #f59e0b; }
        .log-level-error { color: #ef4444; }
        .refresh-btn { background: #667eea; color: white; border: none; padding: 10px 20px; border-radius: 6px; cursor: pointer; font-size: 1rem; margin-bottom: 20px; transition: background 0.3s; }
        .refresh-btn:hover { background: #5a67d8; }
        .loading { text-align: center; padding: 20px; color: #666; }
        @media (max-width: 768px) { .container { padding: 10px; } .header h1 { font-size: 2rem; } .dashboard-grid { grid-template-columns: 1fr; } }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🚀 Uniswap 后端监控面板</h1>
            <p>实时系统状态和性能监控</p>
        </div>
        <button class="refresh-btn" onclick="refreshData()">🔄 刷新数据</button>
        <div class="dashboard-grid" id="stats-grid">
            <div class="loading">加载中...</div>
        </div>
        <div class="logs-container">
            <h3>📋 最近日志</h3>
            <div id="logs-content">
                <div class="loading">加载日志中...</div>
            </div>
        </div>
    </div>
    <script>
        function formatBytes(bytes) {
            if (bytes === 0) return '0 Bytes';
            const k = 1024;
            const sizes = ['Bytes', 'KB', 'MB', 'GB'];
            const i = Math.floor(Math.log(bytes) / Math.log(k));
            return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
        }
        function getStatusClass(status) {
            if (status === 'healthy') return 'status-healthy';
            if (status === 'warning') return 'status-warning';
            return 'status-error';
        }
        function renderStats(data) {
            const grid = document.getElementById('stats-grid');
            grid.innerHTML = 
                '<div class="card">' +
                    '<h3>📊 系统概览</h3>' +
                    '<div class="metric">' +
                        '<span class="metric-label">运行时间</span>' +
                        '<span class="metric-value">' + data.uptime + '</span>' +
                    '</div>' +
                    '<div class="metric">' +
                        '<span class="metric-label">CPU 使用率</span>' +
                        '<span class="metric-value">' + data.cpuUsage + '</span>' +
                    '</div>' +
                    '<div class="metric">' +
                        '<span class="metric-label">活跃连接</span>' +
                        '<span class="metric-value">' + data.activeConnections + '</span>' +
                    '</div>' +
                '</div>' +
                '<div class="card">' +
                    '<h3>💾 内存使用</h3>' +
                    '<div class="metric">' +
                        '<span class="metric-label">RSS</span>' +
                        '<span class="metric-value">' + data.memoryUsage.rss + '</span>' +
                    '</div>' +
                    '<div class="metric">' +
                        '<span class="metric-label">堆内存使用</span>' +
                        '<span class="metric-value">' + data.memoryUsage.heapUsed + '</span>' +
                    '</div>' +
                    '<div class="metric">' +
                        '<span class="metric-label">堆内存总量</span>' +
                        '<span class="metric-value">' + data.memoryUsage.heapTotal + '</span>' +
                    '</div>' +
                '</div>' +
                '<div class="card">' +
                    '<h3>🌐 请求统计</h3>' +
                    '<div class="metric">' +
                        '<span class="metric-label">总请求数</span>' +
                        '<span class="metric-value">' + data.requests.toLocaleString() + '</span>' +
                    '</div>' +
                    '<div class="metric">' +
                        '<span class="metric-label">错误数</span>' +
                        '<span class="metric-value">' + data.errors.toLocaleString() + '</span>' +
                    '</div>' +
                    '<div class="metric">' +
                        '<span class="metric-label">平均响应时间</span>' +
                        '<span class="metric-value">' + data.avgResponseTime + 'ms</span>' +
                    '</div>' +
                '</div>' +
                '<div class="card">' +
                    '<h3>🖥️ 系统信息</h3>' +
                    '<div class="metric">' +
                        '<span class="metric-label">平台</span>' +
                        '<span class="metric-value">' + data.systemInfo.platform + '</span>' +
                    '</div>' +
                    '<div class="metric">' +
                        '<span class="metric-label">Node.js 版本</span>' +
                        '<span class="metric-value">' + data.systemInfo.nodeVersion + '</span>' +
                    '</div>' +
                    '<div class="metric">' +
                        '<span class="metric-label">总内存</span>' +
                        '<span class="metric-value">' + data.systemInfo.totalMemory + '</span>' +
                    '</div>' +
                '</div>';
        }
        function renderLogs(logs) {
            const container = document.getElementById('logs-content');
            if (logs.length === 0) {
                container.innerHTML = '<div class="loading">暂无日志</div>';
                return;
            }
            container.innerHTML = logs.map(log => 
                '<div class="log-entry">' +
                    '<div class="log-timestamp">' + new Date(log.timestamp).toLocaleString() + '</div>' +
                    '<div class="log-level-' + (log.level || 'info') + '">[' + (log.level ? log.level.toUpperCase() : 'INFO') + ']</div>' +
                    '<div>' + (log.message || log.msg || JSON.stringify(log)) + '</div>' +
                '</div>'
            ).join('');
        }
        async function loadData() {
            try {
                const [statsResponse, logsResponse] = await Promise.all([
                    fetch('/api/stats'),
                    fetch('/api/logs?lines=50')
                ]);
                const stats = await statsResponse.json();
                const logs = await logsResponse.json();
                renderStats(stats);
                renderLogs(logs.logs);
            } catch (error) {
                console.error('Error loading data:', error);
                document.getElementById('stats-grid').innerHTML = 
                    '<div class="loading">加载失败，请检查服务器状态</div>';
            }
        }
        function refreshData() { loadData(); }
        loadData();
        setInterval(loadData, 30000);
    </script>
</body>
</html>`;
    }

    startMonitoring() {
        // 定期更新系统统计信息
        setInterval(() => {
            this.updateSystemStats();
        }, 5000);
    }

    updateSystemStats() {
        // 更新内存使用情况
        const memUsage = process.memoryUsage();

        // 更新CPU使用率（简化版）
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

        this.stats.cpuUsage = usage;
    }

    // 更新请求统计
    updateRequestStats(responseTime, isError = false) {
        this.stats.requests++;
        if (isError) this.stats.errors++;

        // 更新平均响应时间
        const currentAvg = this.stats.avgResponseTime;
        const requestCount = this.stats.requests;
        this.stats.avgResponseTime = Math.round(
            (currentAvg * (requestCount - 1) + responseTime) / requestCount
        );
    }

    // 添加关闭方法
    async shutdown() {
        return new Promise((resolve) => {
            if (this.server) {
                this.server.close(() => {
                    getLogger().info('监控面板已关闭');
                    resolve();
                });
            } else {
                resolve();
            }
        });
    }
}

export default DashboardWorker;
