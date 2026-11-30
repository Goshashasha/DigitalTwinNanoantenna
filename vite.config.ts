import { viteSingleFile } from 'vite-plugin-singlefile'
import { defineConfig } from 'vitest/config'

// These run the 2D solver for seconds: after the others, so that they do not slow the timed tests down.
const SOLVER = ['tests/fdtd.test.ts', 'tests/simulated.test.ts', 'tests/tune.test.ts', 'tests/atlas.test.ts']

export default defineConfig({
  plugins: [viteSingleFile()],
  test: {
    projects: [
      { test: { name: 'unit', include: ['tests/**/*.test.ts'], exclude: SOLVER, sequence: { groupOrder: 0 } } },
      { test: { name: 'solver', include: SOLVER, sequence: { groupOrder: 1 } } },
    ],
  },
})
