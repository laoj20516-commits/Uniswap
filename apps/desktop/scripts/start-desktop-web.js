/**
 * 启动 Web 开发服务器，等 localhost:3000 就绪后启动 Electron。
 * Windows 上使用 PowerShell 作为 shell，避免 cmd.exe / yarn 找不到 (ENOENT)。
 */
const path = require('path')
const { spawn } = require('child_process')

const rootDir = path.resolve(__dirname, '..', '..')
const desktopDir = path.resolve(__dirname, '..')
const isWin = process.platform === 'win32'
const shell = isWin ? 'powershell.exe' : true

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: 'inherit', shell, ...opts })
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error('Exit ' + code))))
    p.on('error', reject)
  })
}

async function main() {
  const web = spawn('yarn', ['workspace', '@uniswap/interface', 'start'], {
    stdio: 'inherit',
    cwd: rootDir,
    shell,
  })
  web.on('error', (err) => {
    console.error('Web start error:', err)
    process.exit(1)
  })

  await run('npx', ['wait-on', 'http://localhost:3000'], { cwd: rootDir })
  await run('npx', ['electron', '.'], { cwd: desktopDir })
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
