import { expect, test } from 'vitest'
import { DEFAULT_DESIGN, DEFAULT_SCENARIO as S, type Design } from '../src/physics/types'
import { simKey } from '../src/physics/simulated'
import { createJobs, type SimEvent } from '../src/sim/jobs'
import { flush, heldRunner } from './runner'

const design = (patch: Partial<Design> = {}): Design => ({ ...DEFAULT_DESIGN, ...patch })
function setup() {
  const { runner, runs } = heldRunner()
  const jobs = createJobs(runner)
  const events: SimEvent[] = []
  const request = (d: Design, dx = 5) => jobs.request(d, S, dx, (e) => events.push(e))
  const finish = async (from = 0) => { runs.slice(from).forEach((r) => r.resolve()); await flush() }
  return { jobs, runs, events, request, finish }
}
const done = (events: SimEvent[]) => events.filter((e) => e.status === 'done').map((e) => e.key)

test('one request starts the cosine, sine and probe runs and reports their mean progress', async () => {
  const { jobs, runs, events, request, finish } = setup()
  const d = design()
  request(d)
  expect(runs.map((r) => [r.input.quad, r.input.frames, r.input.lambda, r.input.duration]))
    .toEqual([[0, true, 1177, 10], [1, true, 1177, 10], [0, false, 1050, 3]])
  expect(events).toEqual([{ key: simKey(d, S, 5), status: 'running', progress: 0 }])
  runs[0]!.progress(0.6); runs[1]!.progress(0.3)
  expect(events.at(-1)!.progress).toBeCloseTo(0.3, 10)
  expect(jobs.get(simKey(d, S, 5))).toBeUndefined()
  await finish()
  expect(events.at(-1)).toMatchObject({ status: 'done', progress: 1 })
  const data = jobs.get(simKey(d, S, 5))!
  expect(data.dx).toBe(5); expect(data.cos.frames).toHaveLength(1); expect(data.probe.frames).toHaveLength(0)
})

test('a second request cancels the first; only the second reports done', async () => {
  const { runs, events, request, finish } = setup()
  request(design()); request(design({ gap: 12 }))
  expect(runs.map((r) => r.cancelled)).toEqual([true, true, true, false, false, false])
  await finish()
  expect(done(events)).toEqual([simKey(design({ gap: 12 }), S, 5)])
})

test('late resolution of a cancelled run is ignored', async () => {
  const { jobs, runs, events, request, finish } = setup()
  request(design()); jobs.cancel()
  runs[0]!.progress(0.9)
  await finish()
  expect(events.map((e) => e.status)).toEqual(['running'])
  expect(jobs.get(simKey(design(), S, 5))).toBeUndefined()
})

test('same key twice uses the cache, no run', async () => {
  const { runs, events, request, finish } = setup()
  request(design()); await finish()
  request(design({ cep: 90, energy: 50 }))
  expect(runs).toHaveLength(3)
  expect(events.at(-1)).toMatchObject({ status: 'done', key: simKey(design(), S, 5) })
})

test('a rejected run gives failed with a reason', async () => {
  const { jobs, runs, events, request } = setup()
  request(design())
  runs[1]!.reject(new Error('out of memory'))
  await flush()
  expect(events.at(-1)).toMatchObject({ status: 'failed' })
  expect(events.at(-1)!.reason).toContain('out of memory'); expect(events.at(-1)!.reason).toContain('The estimate')
  expect(runs[0]!.cancelled && runs[2]!.cancelled).toBe(true)
  runs[0]!.resolve(); runs[2]!.resolve(); await flush()
  expect(events.at(-1)!.status).toBe('failed'); expect(jobs.get(simKey(design(), S, 5))).toBeUndefined()
})

test('a runner that cannot start gives failed, and the next request runs', async () => {
  const events: SimEvent[] = []
  let broken = true
  const held = heldRunner()
  const jobs = createJobs({ start: (input, on) => { if (broken) throw new Error('no worker'); return held.runner.start(input, on) } })
  jobs.request(design(), S, 5, (e) => events.push(e))
  expect(events.at(-1)).toMatchObject({ status: 'failed' }); expect(events.at(-1)!.reason).toContain('no worker')
  broken = false
  jobs.request(design(), S, 5, (e) => events.push(e))
  held.runs.forEach((r) => r.resolve()); await flush()
  expect(events.at(-1)!.status).toBe('done')
})

test('gap 4 gives unavailable: "The gap is too small for the 2D mesh (under 5 nm)."', () => {
  const { runs, events, request } = setup()
  request(design({ gap: 4 }), 2.5)
  expect(events).toEqual([{ key: simKey(design({ gap: 4 }), S, 2.5), status: 'unavailable', progress: 0, reason: 'The gap is too small for the 2D mesh (under 5 nm).' }])
  expect(runs).toHaveLength(0)
})

test('the cache never holds more than 4 results', async () => {
  const { jobs, runs, request, finish } = setup()
  const keys = Array.from({ length: 30 }, (_, i) => simKey(design({ length: 80 + i }), S, 5))
  for (let i = 0; i < 30; i++) { request(design({ length: 80 + i })); await finish(runs.length - 3) }
  expect(keys.filter((k) => jobs.get(k)).length).toBe(4)
  expect(keys.slice(-4).every((k) => jobs.get(k))).toBe(true)
})

test('a result that is read stays in the cache longer than one that is not', async () => {
  const { jobs, runs, request, finish } = setup()
  for (let i = 0; i < 4; i++) { request(design({ length: 100 + i })); await finish(runs.length - 3) }
  const first = simKey(design({ length: 100 }), S, 5)
  expect(jobs.get(first)).toBeDefined()
  request(design({ length: 200 })); await finish(runs.length - 3)
  expect(jobs.get(first)).toBeDefined()
  expect(jobs.get(simKey(design({ length: 101 }), S, 5))).toBeUndefined()
})
