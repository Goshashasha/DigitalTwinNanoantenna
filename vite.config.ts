import { viteSingleFile } from 'vite-plugin-singlefile'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [viteSingleFile()],
  test: { include: ['tests/**/*.test.ts'] },
})
