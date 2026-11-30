import { expect, test } from 'vitest'
import { currentDensity, incidentPeak, netCurrent, summarize, WORK_FUNCTION, type EmissionInput } from '../src/physics/emission'
import { DEFAULT_DESIGN, type Design } from '../src/physics/types'

/** Gaussian pulse of local peak field F0 (V/nm), gold tip of radius 4 nm and thickness 20 nm. */
const gauss = (F0: number, tau: number, lam = 1177): EmissionInput => ({
  waveform: (t, p) => F0 * Math.exp((-2 * Math.LN2 * t * t) / tau / tau) * Math.cos(((2 * Math.PI * 299.792458) / lam) * t + p),
  tMin: -1.5 * tau, tMax: 1.5 * tau, dt: lam / 299.792458 / 20,
  workFunction: 5.1, area: Math.PI * 4e-9 * 20e-9, repMHz: 78,
})
const D10 = (tau: number) => gauss(15 * 1.4 * Math.sqrt(10 / tau), tau)

test.each([[5, 78.85, 408.7], [6, 21.23, 302.3], [10, 0.1025, 112.3]])('spec table, %d fs', (tau, cep, tot) => {
  const s = summarize(D10(tau))
  expect(s.cepAmplitude / cep).toBeCloseTo(1, 2)
  expect(s.totalCurrent / tot).toBeCloseTo(1, 2)
  expect(s.share).toBeCloseTo(s.cepAmplitude / s.totalCurrent, 12)
})

test('15 fs: share below 1e-5', () => {
  expect(summarize(D10(15)).share).toBeLessThan(1e-5)
})

test('20 fs: cepAmplitude below 1e-5 pA', () => {
  expect(summarize(D10(20)).cepAmplitude).toBeLessThan(1e-5)
})

test('work functions in eV (Michaelson 1977, polycrystalline)', () => {
  expect(WORK_FUNCTION).toEqual({ Au: 5.1, Ag: 4.26, Cu: 4.65, Al: 4.28 })
})

test('current density: (A/phi) F² exp(-B phi^1.5 / F) in A/m², none without a pulling field', () => {
  const expected = (1.541434e-6 / 5.1) * 20e9 ** 2 * Math.exp((-6.83089 * 5.1 ** 1.5) / 20)
  expect(currentDensity(20, 5.1) / expected).toBeCloseTo(1, 12)
  expect(currentDensity(0, 5.1)).toBe(0)
  expect(currentDensity(-20, 5.1)).toBe(0)
})

test('a phase shift of 180 degrees inverts the net current', () => {
  for (const tau of [5, 10])
    for (const phi of [0, 0.7, 2.1, 4]) {
      const a = netCurrent(D10(tau), phi), b = netCurrent(D10(tau), phi + Math.PI)
      expect(Math.abs(a)).toBeGreaterThan(0)
      expect(-b / a).toBeCloseTo(1, 9)
    }
})

test('first harmonic matches netCurrent: 8 fs, amplitude*cos(phi - phase) within 5 % at 4 phases', () => {
  const input = D10(8), { cepAmplitude, cepPhaseDeg } = summarize(input)
  for (const deg of [0, 65, 160, 290]) {
    const phi = (deg * Math.PI) / 180
    const model = cepAmplitude * Math.cos(phi - (cepPhaseDeg * Math.PI) / 180)
    expect(Math.abs(netCurrent(input, phi) - model) / cepAmplitude, `${deg}°`).toBeLessThan(0.05)
  }
})

test('incidentPeak: 190 pJ and 10 fs give 1.4 V/nm, intensity as energy over duration', () => {
  expect(incidentPeak(DEFAULT_DESIGN)).toBeCloseTo(1.4, 12)
  expect(incidentPeak({ ...DEFAULT_DESIGN, energy: 47.5 })).toBeCloseTo(0.7, 12)
  expect(incidentPeak({ energy: 190, duration: 40 } as Design)).toBeCloseTo(0.7, 12)
})

test('peak field and beyondRange: 17 V/nm false, 19 V/nm true, for 5.1 eV', () => {
  const low = summarize(gauss(17, 10)), high = summarize(gauss(19, 10))
  expect(low.peakField / 17).toBeCloseTo(1, 2)
  expect(low.beyondRange).toBe(false)
  expect(high.beyondRange).toBe(true)
})

test('zero field: amplitude 0, total 0, share 0, no NaN', () => {
  const s = summarize(gauss(0, 10))
  expect([s.peakField, s.cepAmplitude, s.totalCurrent, s.share]).toEqual([0, 0, 0, 0])
  expect(Number.isFinite(s.cepPhaseDeg)).toBe(true)
  expect(s.beyondRange).toBe(false)
  expect(netCurrent(gauss(0, 10), 1)).toBe(0)
})

test('halving dt changes cepAmplitude by less than 1e-4 at 10 fs', () => {
  const coarse = D10(10)
  const fine = summarize({ ...coarse, dt: coarse.dt / 2 }).cepAmplitude
  expect(Math.abs(summarize(coarse).cepAmplitude / fine - 1)).toBeLessThan(1e-4)
})

test('summarize takes less than 5 ms at 30 fs', () => {
  const input = D10(30)
  const times = Array.from({ length: 20 }, () => { const start = performance.now(); summarize(input); return performance.now() - start })
  expect(times.sort((a, b) => a - b)[10]).toBeLessThan(5)
})
