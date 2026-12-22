import chalk from 'chalk';
import { existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import dayjs from 'dayjs';
/* -------------------------------------------------------------------------- */
/*                              🔧 配置区（可改）                              */
/* -------------------------------------------------------------------------- */
const LOG_TO_FILE = process.env.LOG_TO_FILE === 'true'; // 是否写文件
const LOG_DIR = process.env.LOG_DIR ?? '.logs'; // 日志目录
const PROD_VERBOSITY = process.env.PROD_LOG_LEVEL ?? 'warn'; // prod 最低级别
const TIMESTAMP_FORMAT = 'YYYY-MM-DD HH:mm:ss.SSS';
/* --------------------------------- 颜色表 --------------------------------- */
const colorize = {
    debug: chalk.cyan,
    info: chalk.green,
    warn: chalk.yellow,
    error: chalk.red,
};
/* ------------------------------- 行内助手 ------------------------------- */
function shouldLog(level) {
    if (process.env.NODE_ENV !== 'production') {
        return true;
    }
    // 生产环境：按等级过滤
    const order = ['debug', 'info', 'warn', 'error'];
    return order.indexOf(level) >= order.indexOf(PROD_VERBOSITY);
}
function writeFile(level, line) {
    if (!LOG_TO_FILE) {
        return;
    }
    const date = dayjs().format('YYYYMMDD');
    const dir = join(process.cwd(), LOG_DIR);
    if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
    }
    appendFileSync(join(dir, `${date}.log`), `${line}\n`);
}
/* --------------------------------- 核心 --------------------------------- */
function baseLogger(level) {
    return (...args) => {
        if (!shouldLog(level)) {
            return;
        }
        const ts = dayjs().format(TIMESTAMP_FORMAT);
        const tag = colorize[level](`[${level.toUpperCase()}]`);
        const line = `${ts} ${tag} ${args.map(String).join(' ')}`;
        // 控制台输出
        // eslint-disable-next-line no-console
        console.log(line);
        // 文件输出
        // eslint-disable-next-line no-control-regex
        writeFile(level, line.replace(/\u001b\[[0-9;]*m/g, '')); // 去掉颜色码
    };
}
export const logger = {
    debug: baseLogger('debug'),
    info: baseLogger('info'),
    warn: baseLogger('warn'),
    error: baseLogger('error'),
};
/* -------------------------------------------------------------------------- */
/*                              🎉  使用示例                                 */
/* -------------------------------------------------------------------------- */
// logger.debug('Connected wallet:', account)
// logger.info ('Server started on', port)
// logger.warn ('Gas price high:', gasPrice)
// logger.error('Unhandled exception:', err) 
//# sourceMappingURL=logger.js.map