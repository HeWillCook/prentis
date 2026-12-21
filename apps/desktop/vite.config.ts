import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  server: { watch: { ignored: ['**/src-tauri/**'] } },
  // UI tests render whole rooms; under parallel load a 5 s default fails on contention, not on
  // behaviour. A stuck test still fails, just later.
  test: { environment: 'jsdom', setupFiles: ['./tests/setup.ts'], testTimeout: 20_000 },
})
