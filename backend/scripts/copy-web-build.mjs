#!/usr/bin/env node

/**
 * 入口：调用 copy-web-build.js 的 run，以本脚本所在目录解析路径（不依赖 process.cwd()）。
 */

import path from 'path';
import { fileURLToPath } from 'url';
import { run } from './copy-web-build.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
run(__dirname);
