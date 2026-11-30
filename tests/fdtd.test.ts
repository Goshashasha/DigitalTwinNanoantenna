// The checks of the 2D FDTD solver (stage C plan, task 1). Reference values come from the checked reference file.
import { expect, test } from 'vitest'
import { runFdtd, transfer, type RunInput, type RunOutput } from '../src/physics/fdtd'

const base: RunInput = {
  dx: 5, gap: 10, length: 220, radius: 4, material: 'Au', index: 1.27, lambda: 1177, duration: 10, quad: 0, metal: true, frames: false,
}
const probe: RunInput = { ...base, lambda: 1050, duration: 3 }
const slow = { timeout: 30000 }

// one run per distinct input: several tests read the same one
const done = new Map<string, RunOutput>()
function run(input: RunInput): RunOutput {
  const key = JSON.stringify(input)
  const out = done.get(key) ?? runFdtd(input)
  done.set(key, out)
  return out
}
const peak = (a: Float32Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
/** Value at time t, in fs from the start of the run: sample k is at (k + 1) * dt. */
function at(wave: Float32Array, dt: number, t: number): number {
  const x = t / dt - 1, k = Math.floor(x)
  return k < 0 || k + 1 >= wave.length ? Number.NaN : wave[k]! + (wave[k + 1]! - wave[k]!) * (x - k)
}
/** Largest difference of two waveforms, relative to the peak of the second. */
const worst = (a: ArrayLike<number>, b: Float32Array) =>
  Array.from(b).reduce((m, v, k) => Math.max(m, Math.abs(a[k]! - v)), 0) / peak(b)
const within = (value: number, expected: number, relative: number) =>
  expect(Math.abs(value / expected - 1), `${value} against ${expected}`).toBeLessThan(relative)

test('no metal: |frame - incRows| below 1e-5 in all frames, incident peak 1 ± 0.001', slow, () => {
  const r = run({ ...base, metal: false, frames: true })
  let difference = 0
  r.frames.forEach((frame, f) => frame.forEach((v, p) => { difference = Math.max(difference, Math.abs(v - r.incRows[f]![Math.floor(p / r.nx)]!)) }))
  console.log(`no metal: largest |total - incident| ${difference.toExponential(2)}, incident peak ${peak(r.incWave).toFixed(5)}`)
  expect(r.frames.length).toBeGreaterThan(0)
  expect(difference).toBeLessThan(1e-5)
  expect(Math.abs(peak(r.incWave) - 1)).toBeLessThan(0.001)
})

test('arrival: without metal and with pad 400, the incident peak is within 0.02 fs of tPeak', slow, () => {
  const r = run({ ...base, metal: false, pad: 400 })
  let k = 0
  for (let i = 1; i < r.incWave.length; i++) if (r.incWave[i]! > r.incWave[k]!) k = i
  const [a, b, c] = [r.incWave[k - 1]!, r.incWave[k]!, r.incWave[k + 1]!] // parabola through the three highest samples
  const arrival = (k + 1 + (a - c) / (2 * (a - 2 * b + c))) * r.dt
  console.log(`arrival: tPeak ${r.tPeak.toFixed(4)} fs, travel ${(r.tPeak - 2.2 * base.duration).toFixed(3)} fs, error ${(arrival - r.tPeak).toFixed(4)} fs`)
  expect(Math.abs(arrival - r.tPeak)).toBeLessThan(0.02)
})

test('border: pad 80 and pad 400 differ by less than 2 % of the peak, after time alignment by tPeak', slow, () => {
  const near = run(base), far = run({ ...base, pad: 400 })
  let difference = 0, compared = 0
  for (let k = 0; k < near.steps; k++) {
    const other = at(far.gapWave, far.dt, (k + 1) * near.dt - near.tPeak + far.tPeak)
    if (Number.isNaN(other)) continue
    difference = Math.max(difference, Math.abs(near.gapWave[k]! - other))
    compared++
  }
  console.log(`border: ${((100 * difference) / peak(far.gapWave)).toFixed(3)} % of the peak, ${compared} samples`)
  expect(compared).toBeGreaterThan(0.9 * near.steps)
  expect(difference / peak(far.gapWave)).toBeLessThan(0.02)
})

test('phase combination: cos(0.7)*quad0 + sin(0.7)*quad1 equals a direct run with phase 0.7', slow, () => {
  const a = run(base).gapWave, b = run({ ...base, quad: 1 }).gapWave, direct = run({ ...base, phase: 0.7 }).gapWave
  const combined = Array.from(a, (v, k) => Math.cos(0.7) * v + Math.sin(0.7) * b[k]!)
  console.log(`phase combination: error ${worst(combined, direct).toExponential(2)}`)
  expect(worst(a, direct), 'the phase changes the run').toBeGreaterThan(0.1)
  expect(worst(combined, direct)).toBeLessThan(0.01)
})

test.each([['Au', 15.19], ['Ag', 15.15], ['Cu', 15.08], ['Al', 13.92]] as const)('probe enhancement at 1177 nm, %s', slow, (material, expected) => {
  const value = transfer(run({ ...probe, material }), 1177).enhancement
  console.log(`probe ${material}: ${value.toFixed(3)}`)
  within(value, expected, 0.01)
})

test('enhancement falls from gap 10 to 20 to 30', slow, () => {
  const values = [10, 20, 30].map((gap) => transfer(run({ ...probe, gap }), 1177).enhancement)
  console.log(`gap 10, 20, 30: ${values.map((v) => v.toFixed(3)).join(', ')}`)
  ;[15.19, 9.29, 6.99].forEach((expected, i) => within(values[i]!, expected, 0.02))
  expect(values[0]).toBeGreaterThan(values[1]!); expect(values[1]).toBeGreaterThan(values[2]!)
})

test('length 140 resonates at 1170 ± 20 nm', slow, () => {
  const r = run({ ...probe, length: 140 })
  const lambdas = Array.from({ length: 111 }, (_, i) => 700 + 10 * i)
  const values = lambdas.map((l) => transfer(r, l).enhancement)
  const best = lambdas[values.indexOf(Math.max(...values))]!
  console.log(`length 140: resonance ${best} nm, ${Math.max(...values).toFixed(3)}, at 1177 nm ${transfer(r, 1177).enhancement.toFixed(3)}`)
  expect(Math.abs(best - 1170)).toBeLessThanOrEqual(20)
})

test('probe and 10 fs run agree at 1177 nm within 0.5 %', slow, () => {
  const short = transfer(run(probe), 1177).enhancement, long = transfer(run(base), 1177).enhancement
  console.log(`probe ${short.toFixed(4)}, 10 fs ${long.toFixed(4)}`)
  within(short, long, 0.005)
})

test('field has decayed: last gapWave sample below 1 % of peak for durations 3, 10, 30', slow, () => {
  for (const duration of [3, 10, 30]) {
    const { gapWave } = run({ ...base, duration })
    const left = Math.abs(gapWave[gapWave.length - 1]!) / peak(gapWave)
    console.log(`decay ${duration} fs: ${(100 * left).toFixed(4)} %`)
    expect(left, `${duration} fs`).toBeLessThan(0.01)
  }
})

test('frames true: 61 frames from -15 to 15 fs (± one dt); enhancementMap at the centre between 14 and 18', slow, () => {
  const r = run({ ...base, frames: true })
  expect(r.frames).toHaveLength(61); expect(r.incRows).toHaveLength(61); expect(r.frameTimes).toHaveLength(61)
  expect(Math.abs(r.frameTimes[0]! + 15)).toBeLessThan(r.dt)
  expect(Math.abs(r.frameTimes[60]! - 15)).toBeLessThan(r.dt)
  const middle = ((r.ny - 1) / 2) * r.nx + r.nx / 2 // the two columns beside x = 0
  const centre = [r.enhancementMap![middle - 1]!, r.enhancementMap![middle]!]
  console.log(`frames: ${r.nx} x ${r.ny}, map at the centre ${centre.map((v) => v.toFixed(3)).join(', ')}`)
  for (const v of centre) { expect(v).toBeGreaterThan(14); expect(v).toBeLessThan(18) }
})
