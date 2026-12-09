import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['scripts/makeFriendBackup.test.ts'], environment: 'node' } })
