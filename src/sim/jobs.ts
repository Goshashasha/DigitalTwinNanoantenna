// One simulation at a time (three runs), the recent results kept by key.
import type { RunInput, RunOutput } from '../physics/fdtd'
import { effectiveGeometry } from '../physics/proxy'
import { meshFor, runInputs, simKey, type SimData } from '../physics/simulated'
import type { Design, Scenario } from '../physics/types'

export type SimStatus = 'idle' | 'running' | 'done' | 'unavailable' | 'failed'
export interface Runner { start(input: RunInput, onProgress: (f: number) => void): { done: Promise<RunOutput>; cancel(): void } }
export interface SimEvent { key: string; status: SimStatus; progress: number; reason?: string }
export interface Jobs {
  request(d: Design, s: Scenario, dx: number, on: (e: SimEvent) => void): void
  cancel(): void
  get(key: string): SimData | undefined
}

export const TOO_SMALL = 'The gap is too small for the 2D mesh (under 5 nm).'

export function createJobs(runner: Runner, cacheSize = 4): Jobs {
  const cache = new Map<string, SimData>() // oldest first
  let current: (() => void) | undefined // stops the job in progress

  const get = (key: string) => {
    const data = cache.get(key)
    if (data) { cache.delete(key); cache.set(key, data) }
    return data
  }
  const cancel = () => { current?.(); current = undefined }

  return {
    get,
    cancel,
    request(d, s, dx, on) {
      cancel()
      const key = simKey(d, s, dx)
      const report = (status: SimStatus, progress: number, reason?: string) => on({ key, status, progress, ...(reason ? { reason } : {}) })
      if (meshFor(effectiveGeometry(d, s).gap) === null) return report('unavailable', 0, TOO_SMALL)
      if (get(key)) return report('done', 1)

      const runs: ReturnType<Runner['start']>[] = []
      let live = true
      const stop = () => { live = false; runs.forEach((r) => r.cancel()) }
      const fail = (error: unknown) => {
        if (!live) return
        stop()
        report('failed', 0, `The simulation could not run (${error instanceof Error ? error.message : String(error)}). The estimate is shown.`)
      }
      current = stop
      report('running', 0)
      const parts = [0, 0, 0]
      try {
        const { cos, sin, probe } = runInputs(d, s, dx)
        for (const [i, input] of [cos, sin, probe].entries())
          runs.push(runner.start(input, (fraction) => {
            if (!live) return
            parts[i] = fraction
            report('running', (parts[0]! + parts[1]! + parts[2]!) / 3)
          }))
      } catch (error) {
        return fail(error)
      }
      Promise.all(runs.map((r) => r.done)).then(([cos, sin, probe]) => {
        if (!live) return
        live = false
        cache.set(key, { cos: cos!, sin: sin!, probe: probe!, dx })
        while (cache.size > cacheSize) cache.delete(cache.keys().next().value!)
        report('done', 1)
      }, fail)
    },
  }
}
