import { pathToFileURL } from 'node:url'
import { createMonopolyServer } from './server.js'

export { createMonopolyServer }
export type { MonopolyServerOptions } from './server.js'

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { port } = await createMonopolyServer({
      port: Number(process.env.PORT ?? 3001),
      host: '0.0.0.0',
      botDelayMs: Number(process.env.BOT_DELAY_MS ?? 350),
    })
    console.log(`大富翁服务已监听 0.0.0.0:${port}`)
  } catch (error) {
    console.error('大富翁服务启动失败。', error)
    process.exitCode = 1
  }
}
