import { createHash } from 'node:crypto'
import { cpSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const output = 'dist/ios'
cpSync('apps/client/pwa', output, { recursive: true })

const index = join(output, 'index.html')
const html = readFileSync(index, 'utf8').replace('<link rel="icon" href="data:," />', `<meta name="theme-color" content="#0b1121" />
    <meta name="apple-mobile-web-app-title" content="大富翁" />
    <link rel="apple-touch-icon" href="./dice-180.png" />
    <link rel="icon" href="./dice-192.png" />
    <link rel="manifest" href="./manifest.webmanifest" />`)
writeFileSync(index, html)

const files = readdirSync(output, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && entry.name !== 'sw.js')
  .map(entry => relative(output, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
  .sort()
const hash = createHash('sha256')
for (const path of files) hash.update(path).update(readFileSync(join(output, path)))
const worker = join(output, 'sw.js')
const source = readFileSync(worker, 'utf8')
const version = hash.update(source).digest('hex').slice(0, 16)
writeFileSync(worker, `const version = '${version}'\nconst files = ${JSON.stringify(files)}\n` + source)
