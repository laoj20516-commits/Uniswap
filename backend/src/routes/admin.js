import express from 'express';
import { getLogger } from '../utils/logger.js';

const router = express.Router();

// 管理员认证中间件
const requireAdmin = (req, res, next) => {
  const adminUser = process.env.ADMIN_USER || 'admin';
  const adminPass = process.env.ADMIN_PASS_BCRYPT;
  
  if (!adminPass) {
    return res.status(500).json({ error: 'Admin password not configured' });
  }

  // 这里应该使用 bcrypt 验证密码
  // 简化版本，实际应该使用 session 或 JWT
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Basic ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const credentials = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
  const [username, password] = credentials.split(':');
  
  if (username !== adminUser || password !== adminPass) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  next();
};

// 工作进程管理API
router.get('/workers', requireAdmin, (req, res) => {
  try {
    const workerManager = req.workerManager;
    if (!workerManager) {
      return res.status(500).json({ error: 'Worker manager not available' });
    }

    const status = workerManager.getWorkerStatus();
    const stats = workerManager.getAllWorkerStats();
    const managerStats = workerManager.getManagerStats();

    res.json({
      success: true,
      data: {
        status: Object.fromEntries(status),
        stats,
        manager: managerStats
      }
    });
  } catch (error) {
    getLogger().error('Error getting worker status:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/workers/:workerName', requireAdmin, (req, res) => {
  try {
    const { workerName } = req.params;
    const workerManager = req.workerManager;
    
    if (!workerManager) {
      return res.status(500).json({ error: 'Worker manager not available' });
    }

    const status = workerManager.getWorkerStatus(workerName);
    const stats = workerManager.getWorkerStats(workerName);

    res.json({
      success: true,
      data: {
        name: workerName,
        status,
        stats
      }
    });
  } catch (error) {
    getLogger().error(`Error getting worker ${req.params.workerName} status:`, error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/workers/:workerName/start', requireAdmin, async (req, res) => {
  try {
    const { workerName } = req.params;
    const workerManager = req.workerManager;
    
    if (!workerManager) {
      return res.status(500).json({ error: 'Worker manager not available' });
    }

    switch (workerName) {
      case 'dashboard':
        await workerManager.startDashboard();
        break;
      case 'monitor':
        await workerManager.startMonitor();
        break;
      case 'scheduler':
        await workerManager.startScheduler();
        break;
      default:
        return res.status(400).json({ error: `Unknown worker: ${workerName}` });
    }

    res.json({
      success: true,
      message: `Worker ${workerName} started successfully`
    });
  } catch (error) {
    getLogger().error(`Error starting worker ${req.params.workerName}:`, error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/workers/:workerName/stop', requireAdmin, async (req, res) => {
  try {
    const { workerName } = req.params;
    const workerManager = req.workerManager;
    
    if (!workerManager) {
      return res.status(500).json({ error: 'Worker manager not available' });
    }

    await workerManager.stopWorker(workerName);

    res.json({
      success: true,
      message: `Worker ${workerName} stopped successfully`
    });
  } catch (error) {
    getLogger().error(`Error stopping worker ${req.params.workerName}:`, error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/workers/:workerName/restart', requireAdmin, async (req, res) => {
  try {
    const { workerName } = req.params;
    const workerManager = req.workerManager;
    
    if (!workerManager) {
      return res.status(500).json({ error: 'Worker manager not available' });
    }

    await workerManager.restartWorker(workerName);

    res.json({
      success: true,
      message: `Worker ${workerName} restarted successfully`
    });
  } catch (error) {
    getLogger().error(`Error restarting worker ${req.params.workerName}:`, error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 工作进程健康检查
router.get('/workers/health', requireAdmin, async (req, res) => {
  try {
    const workerManager = req.workerManager;
    
    if (!workerManager) {
      return res.status(500).json({ error: 'Worker manager not available' });
    }

    const health = await workerManager.healthCheck();

    res.json({
      success: true,
      data: health
    });
  } catch (error) {
    getLogger().error('Error checking worker health:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 调度器任务管理
router.get('/scheduler/jobs', requireAdmin, (req, res) => {
  try {
    const workerManager = req.workerManager;
    
    if (!workerManager) {
      return res.status(500).json({ error: 'Worker manager not available' });
    }

    const scheduler = workerManager.workers.get('scheduler');
    if (!scheduler) {
      return res.status(404).json({ error: 'Scheduler worker not found' });
    }

    const jobList = scheduler.getJobList();

    res.json({
      success: true,
      data: jobList
    });
  } catch (error) {
    getLogger().error('Error getting scheduler jobs:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/scheduler/jobs/:jobName/execute', requireAdmin, async (req, res) => {
  try {
    const { jobName } = req.params;
    const workerManager = req.workerManager;
    
    if (!workerManager) {
      return res.status(500).json({ error: 'Worker manager not available' });
    }

    const scheduler = workerManager.workers.get('scheduler');
    if (!scheduler) {
      return res.status(404).json({ error: 'Scheduler worker not found' });
    }

    await scheduler.executeJobNow(jobName);

    res.json({
      success: true,
      message: `Job ${jobName} executed successfully`
    });
  } catch (error) {
    getLogger().error(`Error executing job ${req.params.jobName}:`, error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 系统信息
router.get('/system/info', requireAdmin, (req, res) => {
  try {
    const os = require('os');
    const memUsage = process.memoryUsage();
    
    const systemInfo = {
      platform: os.platform(),
      arch: os.arch(),
      nodeVersion: process.version,
      uptime: os.uptime(),
      totalMemory: formatBytes(os.totalmem()),
      freeMemory: formatBytes(os.freemem()),
      loadAverage: os.loadavg(),
      process: {
        pid: process.pid,
        uptime: process.uptime(),
        memory: {
          rss: formatBytes(memUsage.rss),
          heapUsed: formatBytes(memUsage.heapUsed),
          heapTotal: formatBytes(memUsage.heapTotal),
          external: formatBytes(memUsage.external)
        }
      }
    };

    res.json({
      success: true,
      data: systemInfo
    });
  } catch (error) {
    getLogger().error('Error getting system info:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 日志查看
router.get('/logs', requireAdmin, (req, res) => {
  try {
    const fs = require('fs');
    const path = require('path');
    
    const lines = parseInt(req.query.lines) || 100;
    const logPath = path.join(process.cwd(), 'logs', 'combined.log');
    
    if (!fs.existsSync(logPath)) {
      return res.json({
        success: true,
        data: { logs: [] }
      });
    }

    const content = fs.readFileSync(logPath, 'utf8');
    const logLines = content.split('\n').filter(line => line.trim());
    const recentLogs = logLines.slice(-lines).map(line => {
      try {
        return JSON.parse(line);
      } catch {
        return { message: line, timestamp: new Date().toISOString() };
      }
    });

    res.json({
      success: true,
      data: { logs: recentLogs }
    });
  } catch (error) {
    getLogger().error('Error reading logs:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 工具函数
function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export default router; 