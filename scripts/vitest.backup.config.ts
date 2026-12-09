import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['scripts/makeBackup.test.ts'], environment: 'node' } })
