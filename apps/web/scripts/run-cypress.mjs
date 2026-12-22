#!/usr/bin/env node
import { spawn } from 'node:child_process'

const mode = process.argv[2]
const passthroughArgs = process.argv.slice(3)

const cypressArgs =
  mode === 'open'
    ? ['open', '--browser', 'chrome', '--e2e', ...passthroughArgs]
    : ['run', '--browser', 'chrome', '--e2e', ...passthroughArgs]

const env = { ...process.env }
if (process.platform === 'win32') {
  const systemRoot = process.env.SystemRoot || 'C:\\Windows'
  const pathDirs = [
    `${systemRoot}\\System32`,
    `${systemRoot}\\System32\\WindowsPowerShell\\v1.0`,
  ]
  const currentPath = env.PATH || env.Path || ''
  let nextPath = currentPath
  for (const dir of pathDirs) {
    if (!nextPath.toLowerCase().includes(dir.toLowerCase())) {
      nextPath = `${nextPath};${dir}`
    }
  }
  env.PATH = nextPath
  env.Path = nextPath
}

const child = spawn('cypress', cypressArgs, {
  stdio: 'inherit',
  shell: true,
  env,
})

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 1)
})
