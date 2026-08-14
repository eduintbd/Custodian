import { buildApp } from './app.js'
import { loadConfig } from './config.js'

// Node loads .env natively; absence is fine, the config schema handles defaults.
try {
  process.loadEnvFile('.env')
} catch {
  // No .env present — fall back to the ambient environment.
}

const config = loadConfig()
const app = await buildApp(config)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.log.info(`${signal} received, shutting down`)
    void app.close().then(() => process.exit(0))
  })
}

try {
  await app.listen({ port: config.PORT, host: '0.0.0.0' })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
