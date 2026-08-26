import { resolve } from 'node:path'

/**
 * Loads the server's .env so database-backed tests find DATABASE_URL.
 *
 * Resolved relative to this file rather than the working directory: vitest may
 * be invoked from the workspace root, where a bare '.env' would not be found
 * and every database test would fail with a misleading error.
 *
 * Absence is tolerated so the pure-logic suites still run without a database.
 */
try {
  process.loadEnvFile(resolve(import.meta.dirname, '..', '.env'))
} catch {
  // No .env present.
}

// Request logging drowns the test report; failures are what matter here.
process.env.LOG_LEVEL = 'silent'
