import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    setupFiles: ['./test/setup.ts'],
    // Database-backed tests share seeded rows, so parallel files would race.
    fileParallelism: false,
    // Every query is a round trip to a remote Supabase pooler, so the defaults
    // (5s test, 10s hook) are too tight for multi-step setup.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})
