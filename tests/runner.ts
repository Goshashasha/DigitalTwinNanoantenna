// Test runners for the simulation jobs.
import { runFdtd, type RunInput, type RunOutput } from '../src/physics/fdtd'
import type { Runner } from '../src/sim/jobs'

export interface Held {
  input: RunInput; cancelled: boolean
  progress(fraction: number): void; resolve(output?: RunOutput): void; reject(error: Error): void
}

/** Runs nothing by itself: the test resolves or rejects each run. */
export function heldRunner() {
  const runs: Held[] = []
  const runner: Runner = {
    start(input, onProgress) {
      let resolve!: (o: RunOutput) => void, reject!: (e: Error) => void
      const done = new Promise<RunOutput>((yes, no) => { resolve = yes; reject = no })
      const held: Held = { input, cancelled: false, progress: onProgress, resolve: (o = emptyRun(input)) => resolve(o), reject: (e) => reject(e) }
      runs.push(held)
      return { done, cancel: () => { held.cancelled = true } }
    },
  }
  return { runner, runs }
}

/** The smallest output a simulated result can be read from. */
export function emptyRun(input: RunInput): RunOutput {
  const zeros = () => new Float32Array(4)
  return {
    dt: 0.01, steps: 4, tPeak: 0.02, nx: 2, ny: 3, dx: input.dx, gapWave: zeros(), incWave: Float32Array.from([0, 1, 0, -1]),
    frameTimes: input.frames ? [0] : [], frames: input.frames ? [new Float32Array(6)] : [], incRows: input.frames ? [new Float32Array(3)] : [],
    enhancementMap: input.frames && input.quad === 0 ? new Float32Array(6) : null,
  }
}

/** Lets resolved promises run their callbacks. */
export const flush = () => new Promise<void>((done) => setImmediate(done))

/** The real solver, one run per distinct input for the whole test file. */
const computed = new Map<string, RunOutput>()
export function solve(input: RunInput): RunOutput {
  const key = JSON.stringify(input)
  const output = computed.get(key) ?? runFdtd(input)
  computed.set(key, output)
  return output
}
export const solverRunner: Runner = {
  start: (input) => ({ done: Promise.resolve().then(() => solve(input)), cancel: () => {} }),
}
