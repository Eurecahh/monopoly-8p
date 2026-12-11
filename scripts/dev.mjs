import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { networkInterfaces } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const clientDir = join(root, 'apps', 'client')
const serverDir = join(root, 'apps', 'server')
const clientRequire = createRequire(join(clientDir, 'package.json'))
const children = new Map()

function run(command, args, options = {}) {
  const child = spawn(command, args, { cwd: root, stdio: 'inherit', ...options })
  const done = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', resolve)
  })
  children.set(child, done)
  return done
}

function stopChildren() {
  for (const child of children.keys()) {
    if (child.exitCode === null && child.signalCode === null) child.kill()
  }
}

process.once('SIGINT', () => {
  process.exitCode = 130
  stopChildren()
})
process.once('SIGTERM', () => {
  process.exitCode = 143
  stopChildren()
})

async function start() {
  const npm = process.env.npm_execpath
  const buildExit = npm
    ? await run(process.execPath, [npm, 'run', 'build:libs'])
    : await run('npm', ['run', 'build:libs'], { shell: process.platform === 'win32' })
  if (process.exitCode) return
  if (buildExit !== 0) {
    process.exitCode = buildExit ?? 1
    return
  }

  const vite = join(dirname(clientRequire.resolve('vite/package.json')), 'bin', 'vite.js')
  const server = run(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: serverDir, env: { ...process.env, PORT: '3001' },
  })
  const client = run(process.execPath, [vite, '--host', '0.0.0.0', '--port', '5173', '--strictPort'], { cwd: clientDir })

  console.log('本机访问 http://localhost:5173')
  const addresses = new Set(Object.values(networkInterfaces()).flatMap(interfaces =>
    (interfaces ?? []).filter(info => info.family === 'IPv4' && !info.internal).map(info => info.address)))
  for (const address of addresses) console.log(`局域网访问 http://${address}:5173`)

  const exitCode = await Promise.race([server, client])
  process.exitCode ??= exitCode || 1
}

try {
  await start()
} catch (error) {
  console.error('开发服务启动失败。', error)
  process.exitCode ||= 1
} finally {
  stopChildren()
  await Promise.allSettled(children.values())
}
