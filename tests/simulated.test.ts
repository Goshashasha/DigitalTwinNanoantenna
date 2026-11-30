import { expect, test } from 'vitest'
import { incidentPeak } from '../src/physics/emission'
import { inMetal } from '../src/physics/fdtd'
import { meshFor, resultFromSim, runInputs, simKey, type SimData } from '../src/physics/simulated'
import { DEFAULT_DESIGN, DEFAULT_SCENARIO as S, RANGES, type Design, type FieldLayer, type PhysicsResult } from '../src/physics/types'
import { triangleOutline } from '../src/scene/geometry'
import { solve } from './runner'

const slow = { timeout: 60000 }
const design = (patch: Partial<Design> = {}): Design => ({ ...DEFAULT_DESIGN, ...patch })
const data = (patch: Partial<Design> = {}, dx = 5): SimData => {
  const inputs = runInputs(design(patch), S, dx)
  return { cos: solve(inputs.cos), sin: solve(inputs.sin), probe: solve(inputs.probe), dx }
}
const sim = (patch: Partial<Design> = {}, from: Partial<Design> = patch) => resultFromSim(design(patch), S, data(from))
const times = Array.from({ length: 301 }, (_, i) => (i - 150) / 10)
const peakOf = (f: (t: number) => number) => Math.max(...times.map((t) => Math.abs(f(t))))
function layer(r: PhysicsResult, id: FieldLayer, t: number) {
  const out = new Float32Array(r.field.nx * r.field.ny)
  r.field.sample(id, t, out)
  return out
}
/** Centre of the map cell, in nm: the same convention as the plane that shows it. */
const cell = (r: PhysicsResult, i: number, j: number) => {
  const { nx, ny, width, height } = r.field
  return [-width / 2 + ((i + 0.5) * width) / nx, -height / 2 + ((j + 0.5) * height) / ny] as const
}

test('meshFor: 4.9 → null, 5 → 2.5, 6 → 3, 8 → 4, 10 → 5, 60 → 5', () => {
  expect([4.9, 5, 6, 8, 10, 60].map(meshFor)).toEqual([null, 2.5, 3, 4, 5, 5])
})

test('cep, energy, pol, rep and thickness do not change simKey; wear, index and duration do', () => {
  const key = simKey(design(), S, 5)
  for (const patch of [{ cep: 90 }, { energy: 300 }, { pol: 45 }, { rep: 10 }, { thickness: 40 }])
    expect(simKey(design(patch), S, 5), Object.keys(patch)[0]).toBe(key)
  expect(simKey(design(), { wear: 0, pulses: 3 }, 5)).toBe(key)
  for (const patch of [{ gap: 11 }, { length: 221 }, { radius: 5 }, { material: 'Ag' as const }, { index: 1.5 }, { lambda: 1200 }, { duration: 6 }])
    expect(simKey(design(patch), S, 5), Object.keys(patch)[0]).not.toBe(key)
  expect(simKey(design(), { wear: 10, pulses: 9 }, 5)).not.toBe(key)
  expect(simKey(design(), S, 2.5)).not.toBe(key)
})

test('wear reaches the solver through the effective gap and radius only', slow, () => {
  const { cos, sin, probe } = runInputs(design(), { wear: 50, pulses: 9 }, 5)
  for (const input of [cos, sin, probe]) expect(input).toMatchObject({ gap: 13.25, radius: 10, length: 220, index: 1.27, dx: 5, metal: true })
  expect([cos.quad, sin.quad, probe.quad]).toEqual([0, 1, 0])
  const r = resultFromSim(design(), { wear: 50, pulses: 9 }, data({ gap: 13.25, radius: 10 }))
  expect([r.effectiveGap, r.effectiveRadius]).toEqual([13.25, 10])
  expect(r.enhancement).toBeCloseTo(sim({ gap: 13.25, radius: 10 }).enhancement, 10) // no extra wear factor
})

test('units, provenance and notes of a simulated result', slow, () => {
  const r = sim()
  expect(r.units).toEqual({ field: 'V/nm', current: 'pA', emission: 'µA' })
  expect(r.provenance).toEqual({ field: 'simulated', enhancement: 'simulated', spectrum: 'simulated', current: 'estimated' })
  expect(r.notes).toContain('Waveguide coupling and mode area are assumed equal to Yang 2020.')
  expect(r.notes).toContain('No image charge, no space charge, every emitted electron is collected.')
  expect(r.notes).toContain('Simulated in 2D: the metal is uniform through its thickness.')
  expect(r.notes).toContain('Uniform surrounding index 1.27. The waveguide is not in the solver.')
  expect(r.notes).toContain('The tip radius is smaller than a mesh cell (5 nm).') // 4 nm
  expect(r.notes.join()).not.toContain('Aluminium')
  expect(sim({ material: 'Al' }).notes).toContain('Aluminium is approximate: up to 38 % error on its permittivity.')
  expect(sim({ radius: 8 }).notes.join()).not.toContain('smaller than a mesh cell')
  // the 220 nm antenna resonates above the range (plan, change 5), the 140 nm one inside it
  expect(r.notes).toContain('Resonance outside 700–1800 nm')
  expect(sim({ length: 140 }).notes.join()).not.toContain('Resonance outside')
})

test('a resonance at the end of the range is said to be outside it', slow, () => {
  const r = sim({ length: 400 })
  expect(r.resonance).toBe(1800)
  expect(r.notes).toContain('Resonance outside 700–1800 nm')
})

test('enhancement, spectrum and resonance come from the probe run', slow, () => {
  const r = sim()
  expect(Math.abs(r.enhancement / 15.19 - 1)).toBeLessThan(0.01)
  expect(r.spectrum(1177)).toBe(r.enhancement)
  expect(r.spectrum(1175)).toBeCloseTo((r.spectrum(1170) + r.spectrum(1180)) / 2, 8)
  const values = Array.from({ length: 111 }, (_, i) => r.spectrum(700 + 10 * i))
  expect(r.spectrum(r.resonance)).toBe(Math.max(...values))
  console.log(`default: enhancement ${r.enhancement.toFixed(3)}, resonance ${r.resonance} nm (${r.spectrum(r.resonance).toFixed(3)}×)`)
  expect(sim({ pol: 60 }, {}).enhancement).toBeCloseTo(r.enhancement / 2, 8)
})

test('total = reference + induced on every frame', slow, () => {
  const r = sim({ cep: 37 }, {})
  const frames = data().cos.frameTimes
  expect(frames).toHaveLength(61)
  let worst = 0
  for (const t of frames) {
    const total = layer(r, 'total', t), reference = layer(r, 'reference', t), induced = layer(r, 'induced', t)
    total.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - reference[k]! - induced[k]!)) })
    expect(Math.max(...total.map(Math.abs))).toBeLessThanOrEqual(r.field.max.total * (1 + 1e-6))
    expect(Math.max(...reference.map(Math.abs))).toBeLessThanOrEqual(r.field.max.reference * (1 + 1e-6))
    expect(Math.max(...induced.map(Math.abs))).toBeLessThanOrEqual(r.field.max.induced * (1 + 1e-6))
  }
  expect(worst / r.field.max.total).toBeLessThan(1e-5)
  expect(r.field.max.enhancement).toBe(Math.max(...layer(r, 'enhancement', 0)))
})

test('the map shows the nearest frame, without interpolation', slow, () => {
  const r = sim()
  const [a, b] = [data().cos.frameTimes[30]!, data().cos.frameTimes[31]!]
  expect(layer(r, 'total', a + 0.2 * (b - a))).toEqual(layer(r, 'total', a))
  expect(layer(r, 'total', a + 0.8 * (b - a))).toEqual(layer(r, 'total', b))
})

test('the field map lines up with the antenna: hot spot in the gap, little field in the metal, symmetric in x', slow, () => {
  const r = sim()
  const { nx, ny, width, height } = r.field
  const run = data().cos
  expect([nx, ny, width, height]).toEqual([run.nx, run.ny, run.nx * 5, run.ny * 5])
  // the outline drawn in 3D is the shape the solver uses
  const polygon = triangleOutline(10, 220, 4, 1)
  const inside = (x: number, y: number) => polygon.reduce((odd, [x1, y1], i) => {
    const [x2, y2] = polygon[(i + 1) % polygon.length]!
    return (y1 > y) !== (y2 > y) && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1) ? !odd : odd
  }, false)
  const edge = [-1.5, 0, 1.5]
  for (let x = 6; x < 224; x += 3.7) for (let y = -126; y < 126; y += 3.3)
    if (edge.every((a) => edge.every((b) => inside(x + a, y + b) === inside(x, y)))) expect(inMetal(x, y, 10, 220, 4), `${x} ${y}`).toBe(inside(x, y))
  const map = layer(r, 'enhancement', 0), total = layer(r, 'total', 0)
  let asymmetry = 0, inMetalSum = 0, inMetalCells = 0, hot = 0
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, [x, y] = cell(r, i, j)
    asymmetry = Math.max(asymmetry, Math.abs(total[k]! - total[j * nx + (nx - 1 - i)]!))
    // cells whose neighbours are metal too
    if ([-5, 0, 5].every((a) => [-5, 0, 5].every((b) => inMetal(x + a, y + b, 10, 220, 4)))) { inMetalSum += Math.abs(total[k]!); inMetalCells++ }
    if (map[k]! > map[hot]!) hot = k
  }
  const [hx, hy] = cell(r, hot % nx, Math.floor(hot / nx))
  const gapField = Math.abs(total[Math.floor(ny / 2) * nx + nx / 2]!)
  console.log(`map ${nx} x ${ny}: hottest cell (${hx}, ${hy}) ${map[hot]!.toFixed(1)}×, gap ${gapField.toFixed(2)} V/nm, mean in metal ${(inMetalSum / inMetalCells).toFixed(3)} V/nm, asymmetry ${(asymmetry / r.field.max.total).toExponential(1)}`)
  expect(inMetalCells).toBeGreaterThan(100)
  expect(inMetalSum / inMetalCells).toBeLessThan(0.05 * gapField)
  expect(asymmetry).toBeLessThan(0.01 * r.field.max.total)
  expect(Math.abs(hx)).toBeLessThan(5 + 4 + 5); expect(Math.abs(hy)).toBeLessThan(4 + 10)
})

test('the reference is a plane wave that moves towards +y', slow, () => {
  const r = sim()
  const { nx, ny } = r.field
  const speed = 299.792458 / 1.27, rows = Math.round((speed * 0.5) / 5) // rows travelled in one frame
  const middle = Math.floor(ny / 2)
  let towards = 0, away = 0, amplitude = 0
  for (let f = 20; f < 40; f++) {
    const t = data().cos.frameTimes[f]!
    const now = layer(r, 'reference', t), later = layer(r, 'reference', t + 0.5), earlier = layer(r, 'reference', t - 0.5)
    for (let j = 0; j < ny; j++) for (let i = 1; i < nx; i++) expect(now[j * nx + i]).toBe(now[j * nx])
    amplitude = Math.max(amplitude, Math.abs(now[middle * nx]!))
    towards = Math.max(towards, Math.abs(later[(middle + rows) * nx]! - now[middle * nx]!))
    away = Math.max(away, Math.abs(earlier[(middle + rows) * nx]! - now[middle * nx]!))
  }
  expect(towards).toBeLessThan(0.15 * amplitude)
  expect(away).toBeGreaterThan(0.5 * amplitude)
})

test('cep 180 inverts localWaveform; polarization 90 gives zero field and share 0, no NaN', slow, () => {
  const zero = sim(), half = sim({ cep: 180 }, {})
  const peak = peakOf(zero.localWaveform)
  expect(peak).toBeGreaterThan(1)
  for (const t of times) expect(Math.abs(half.localWaveform(t) + zero.localWaveform(t))).toBeLessThan(1e-9 * peak)
  expect(half.cepResponse(0)).toBeCloseTo(zero.cepResponse(0), 10)
  expect(zero.cepResponse(180)).toBeCloseTo(-zero.cepResponse(0), 10)

  const across = sim({ pol: 90 }, {})
  expect(peakOf(across.localWaveform)).toBe(0)
  expect(across.enhancement).toBe(0)
  for (const id of ['total', 'reference', 'induced', 'enhancement'] as const) {
    expect(layer(across, id, 0).every((v) => v === 0), id).toBe(true)
    expect(across.field.max[id], id).toBe(0)
  }
  const { share, totalCurrent, cepAmplitude, peakField } = across.emissionSummary
  expect([share, totalCurrent, cepAmplitude, peakField]).toEqual([0, 0, 0, 0])
  expect(across.resonance).toBe(zero.resonance)
  expect(Number.isFinite(across.cepResponse(40)) && Number.isFinite(across.emission(0).forward)).toBe(true)
})

test('localWaveform peak at cep 0 ≈ incidentPeak * enhancement within 5 % at 10 fs', slow, () => {
  const r = sim()
  const expected = incidentPeak(design()) * r.enhancement
  console.log(`local peak ${peakOf(r.localWaveform).toFixed(3)} V/nm, incident x enhancement ${expected.toFixed(3)}`)
  expect(Math.abs(peakOf(r.localWaveform) / expected - 1)).toBeLessThan(0.05)
  expect(Math.abs(peakOf(r.incidentWaveform) / incidentPeak(design()) - 1)).toBeLessThan(0.01)
  expect(Math.abs(r.incidentWaveform(0) / incidentPeak(design()) - 1)).toBeLessThan(0.01) // time zero is the incident peak
})

test('energy x4 doubles the waveform without a new run', slow, () => {
  const shared = data()
  const one = resultFromSim(design({ energy: 90 }), S, shared), four = resultFromSim(design({ energy: 360 }), S, shared)
  for (const t of times) expect(four.localWaveform(t)).toBeCloseTo(2 * one.localWaveform(t), 10)
  expect(simKey(design({ energy: 90 }), S, 5)).toBe(simKey(design({ energy: 360 }), S, 5))
})

test.each([[10, 0.120, 124.5], [5, 92.5, 454.5]])(
  'gap 10, length 220, radius 4, Au, 190 pJ: %i fs gives %f pA and %f pA total, within 2 %%', slow, (duration, amplitude, total) => {
    const { cepAmplitude, totalCurrent } = sim({ duration }).emissionSummary
    console.log(`${duration} fs: CEP-sensitive ${cepAmplitude.toPrecision(4)} pA, total ${totalCurrent.toPrecision(4)} pA`)
    expect(Math.abs(cepAmplitude / amplitude - 1)).toBeLessThan(0.02)
    expect(Math.abs(totalCurrent / total - 1)).toBeLessThan(0.02)
  })

test('finite at the longest and shortest pulses and the range ends of the antenna', slow, () => {
  for (const patch of [{ duration: RANGES.duration.min, length: 80, radius: 25 }, { duration: RANGES.duration.max, gap: 60, lambda: 700, index: 2.5 }]) {
    const r = sim(patch)
    const numbers = [r.enhancement, r.resonance, r.localWaveform(-15), r.localWaveform(15), r.incidentWaveform(0), r.emissionSummary.cepAmplitude,
      r.emissionSummary.totalCurrent, r.spectrum(700), r.spectrum(1800), r.field.max.total, ...layer(r, 'total', -15).slice(0, 50)]
    expect(numbers.every(Number.isFinite), JSON.stringify(patch)).toBe(true)
  }
})
