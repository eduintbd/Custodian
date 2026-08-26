import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    setupFiles: ['./test/setup.ts'],
    // Database-backed tests share seeded rows, so parallel files would race.
    fileParallelism: false,
    testTimeout: 20_000,
  },
})
