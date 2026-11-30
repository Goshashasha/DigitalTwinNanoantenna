// Reference solver for stage C, checked on 2026-11-30 (numbers are in the stage C plan).
// 2D FDTD in the antenna plane: Ex, Ey in plane, Hz out of plane. Light travels along +y, polarized along x.
// Lengths in nm, times in fs. Incident peak field = 1 at the gap centre. H is scaled so that E and H share units.
export const C0 = 299.792458   // nm/fs
const HBAR = 0.6582119569      // eV fs

/** [eps_inf, plasma energy eV, damping eV], least squares on relative permittivity error over 700-1940 nm. */
export const DRUDE = {
  Au: [9, 8.921, 0.074],     // Johnson & Christy 1972, max error 3.7 %
  Ag: [3.8, 9.17, 0.019],    // Johnson & Christy 1972, max error 1.8 %
  Cu: [7.5, 8.856, 0.107],   // Johnson & Christy 1972, max error 1.8 %
  Al: [7.6, 13.137, 0.399],  // Rakic 1995, error up to 38 % below 900 nm: interband transition
} as const

export interface RunInput {
  dx: number
  gap: number
  length: number
  radius: number
  material: keyof typeof DRUDE
  index: number       // uniform surrounding refractive index, >= 1
  lambda: number
  duration: number    // intensity FWHM
  quad: 0 | 1         // carrier phase 0 or 90 degrees
  phase?: number      // rad, added to the carrier phase
  metal: boolean
  frames: boolean     // store field frames and the enhancement map
  pad?: number        // distance between metal and total-field border, nm
}

export interface RunOutput {
  dt: number
  steps: number       // sample k is at time (k + 1) * dt
  tPeak: number       // time of the incident peak at the gap centre
  nx: number          // frame columns, x = (i - nx / 2 + 0.5) * dx
  ny: number          // frame rows,    y = (j - (ny - 1) / 2) * dx
  dx: number
  gapWave: Float32Array      // mean Ex along the axis across the gap
  incWave: Float32Array      // incident field at the gap centre
  frameTimes: number[]       // fs, relative to tPeak
  frames: Float32Array[]     // total Ex
  incRows: Float32Array[]    // incident Ex per row: induced = frame - incRows
  enhancementMap: Float32Array | null  // |E| / |E incident| at the laser wavelength (quad 0 only)
}

export function inMetal(x: number, y: number, gap: number, length: number, radius: number): boolean {
  const th = Math.atan(0.58), u = Math.abs(x) - gap / 2, w = Math.abs(y)
  if (u < 0 || u > length) return false
  const apex = radius / Math.sin(th) - radius   // the sharp apex lies this far in front of the rounded tip
  return u >= radius - radius * Math.sin(th) ? w <= (u + apex) * 0.58 : (u - radius) ** 2 + w * w <= radius * radius
}

/** Absorbing profile: update factors for d/dt f = ... - rate * f. */
function absorber(n: number, h: number, size: number, dx: number, dt: number, v: number, bothEnds: boolean) {
  const a = new Float32Array(n), b = new Float32Array(n)
  const max = (4 * v * Math.log(1e6)) / (2 * size * dx)
  for (let k = 0; k < n; k++) {
    const depth = Math.max(bothEnds ? size - k - h : 0, k + h - (n - 1 - size), 0) / size
    const q = (max * depth ** 3 * dt) / 2
    a[k] = (1 - q) / (1 + q)
    b[k] = 1 / (1 + q)
  }
  return [a, b] as const
}

export function runFdtd(o: RunInput, progress?: (fraction: number) => void): RunOutput {
  const { dx, gap, length, radius, lambda, duration: tau } = o
  const pad = o.pad ?? 80, PML = 12, SF = 4
  const er = o.index ** 2, v = C0 / o.index

  // Grid: total-field box [i0, i1] x [j0, j1], SF scattered-field cells, PML cells.
  const even = (l: number) => 2 * Math.ceil(l / dx / 2)
  const halfHeight = 0.58 * (length + radius / Math.sin(Math.atan(0.58)) - radius)
  const tx = even(2 * length + gap + 2 * pad), ty = even(2 * halfHeight + 2 * pad)
  const i0 = PML + SF, j0 = i0, i1 = i0 + tx, j1 = j0 + ty
  const nx = tx + 2 * i0 + 1, ny = ty + 2 * j0 + 1, N = nx * ny
  const ci = (nx - 1) / 2, cj = (ny - 1) / 2
  // Mirror symmetry about x = 0: Ex and Hz even, Ey odd. Only i >= ci is computed, with Ey = 0 on the mirror.
  const dt = (0.99 * dx) / (C0 * Math.SQRT2), s = (C0 * dt) / dx

  // Ex at (i+1/2, j), Ey at (i, j+1/2), Hz at (i+1/2, j+1/2) split as Hx + Hy (Berenger).
  const Ex = new Float32Array(N), Ey = new Float32Array(N), Hx = new Float32Array(N), Hy = new Float32Array(N)
  const [axE, bxE] = absorber(nx, 0, PML, dx, dt, v, true), [axH, bxH] = absorber(nx, 0.5, PML, dx, dt, v, true)
  const [ayE, byE] = absorber(ny, 0, PML, dx, dt, v, true), [ayH, byH] = absorber(ny, 0.5, PML, dx, dt, v, true)

  // Metal: Drude with an auxiliary current on each metal node.
  const [einf, wpEv, gEv] = DRUDE[o.material]
  const wp = wpEv / HBAR, g = gEv / HBAR
  const ka = (1 - (g * dt) / 2) / (1 + (g * dt) / 2), kb = (wp * wp * dt) / (1 + (g * dt) / 2)
  const ix = new Float32Array(N).fill(1 / er), iy = new Float32Array(N).fill(1 / er)
  const lx: number[] = [], ly: number[] = []
  if (o.metal) for (let j = 0; j < ny; j++) for (let i = ci; i < nx; i++) {
    const q = j * nx + i, x = (i - ci) * dx, y = (j - cj) * dx
    if (inMetal(x + dx / 2, y, gap, length, radius)) { ix[q] = 1 / einf; lx.push(q) }
    if (inMetal(x, y + dx / 2, gap, length, radius)) { iy[q] = 1 / einf; ly.push(q) }
  }
  const mx = Int32Array.from(lx), my = Int32Array.from(ly)
  const Jx = new Float32Array(mx.length), Jy = new Float32Array(my.length)

  // The mean gap field is the voltage across the gap divided by the gap. Field inside the metal is negligible.
  const gapNodes: number[] = []
  for (let i = ci; i < nx; i++) if ((i - ci + 0.5) * dx < gap / 2 + dx) gapNodes.push(cj * nx + i)

  // Incident pulse on a 1D line with the same discretization: row j is index j - j0 + OFF. It is the exact reference.
  const OFF = 10, SRC = 2, na = ny + 100
  const ea = new Float64Array(na), ha = new Float64Array(na)
  const [aE, bE] = absorber(na, 0, 60, dx, dt, v, false), [aH, bH] = absorber(na, 0.5, 60, dx, dt, v, false)
  const t0 = 2.2 * tau, tPeak = t0 + ((cj - j0 + OFF - SRC) * dx) / v, w0 = (2 * Math.PI * C0) / lambda
  const source = (t: number) =>
    Math.exp(-2 * Math.LN2 * ((t - t0) / tau) ** 2) * Math.cos(w0 * (t - t0) + (o.quad * Math.PI) / 2 + (o.phase ?? 0))
  const steps = Math.ceil((tPeak + Math.max(2.2 * tau, 15) + 25) / dt)

  const gapWave = new Float32Array(steps), incWave = new Float32Array(steps)
  const frames: Float32Array[] = [], incRows: Float32Array[] = [], frameTimes: number[] = []
  const bw = tx, bh = ty + 1
  const mirror = (f: Float32Array, j: number) => { for (let i = 0; i < bw / 2; i++) f[j * bw + i] = f[j * bw + bw - 1 - i]! }
  const acc = o.frames && o.quad === 0 ? new Float64Array(bw * bh * 4) : null
  let incRe = 0, incIm = 0

  for (let k = 0; k < steps; k++) {
    const t = (k + 1) * dt
    // Magnetic field, then its total-field border.
    for (let a = 0; a < na - 1; a++) ha[a] = aH[a]! * ha[a]! + bH[a]! * s * (ea[a + 1]! - ea[a]!)
    for (let j = 0; j < ny - 1; j++) {
      const aj = ayH[j]!, bj = byH[j]! * s
      for (let i = ci, q = j * nx + ci; i < nx - 1; i++, q++) {
        Hx[q] = axH[i]! * Hx[q]! - bxH[i]! * s * (Ey[q + 1]! - Ey[q]!)
        Hy[q] = aj * Hy[q]! + bj * (Ex[q + nx]! - Ex[q]!)
      }
    }
    for (let i = ci; i < i1; i++) {
      Hy[(j0 - 1) * nx + i]! -= s * ea[OFF]!
      Hy[j1 * nx + i]! += s * ea[j1 - j0 + OFF]!
    }
    // Electric field, then its total-field border.
    for (let j = 1; j < ny - 1; j++) {
      const aj = ayE[j]!, bj = byE[j]! * s
      for (let i = ci, q = j * nx + ci; i < nx - 1; i++, q++) {
        const h = Hx[q]! + Hy[q]!
        Ex[q] = aj * Ex[q]! + bj * ix[q]! * (h - Hx[q - nx]! - Hy[q - nx]!)
        Ey[q] = axE[i]! * Ey[q]! - bxE[i]! * s * iy[q]! * (h - Hx[q - 1]! - Hy[q - 1]!)
      }
      Ey[j * nx + ci] = 0
    }
    for (let i = ci; i < i1; i++) {
      Ex[j0 * nx + i]! -= (s / er) * ha[OFF - 1]!
      Ex[j1 * nx + i]! += (s / er) * ha[j1 - j0 + OFF]!
    }
    for (let j = j0; j < j1; j++) {
      const h = (s / er) * ha[j - j0 + OFF]!
      Ey[j * nx + i1]! -= h
    }
    for (let a = 1; a < na - 1; a++) ea[a] = aE[a]! * ea[a]! + ((bE[a]! * s) / er) * (ha[a]! - ha[a - 1]!)
    ea[SRC] = source(t)
    // Metal current.
    for (let m = 0; m < mx.length; m++) { const q = mx[m]!; Ex[q]! -= (dt / einf) * Jx[m]!; Jx[m] = ka * Jx[m]! + kb * Ex[q]! }
    for (let m = 0; m < my.length; m++) { const q = my[m]!; Ey[q]! -= (dt / einf) * Jy[m]!; Jy[m] = ka * Jy[m]! + kb * Ey[q]! }

    // Records.
    let sum = 0
    for (const q of gapNodes) sum += Ex[q]!
    gapWave[k] = o.metal ? (2 * sum * dx) / gap : Ex[cj * nx + ci]!
    incWave[k] = ea[cj - j0 + OFF]!
    if (o.frames && frames.length < 61 && t >= tPeak - 15 + 0.5 * frames.length) {
      const f = new Float32Array(bw * bh), r = new Float32Array(bh)
      for (let j = 0; j < bh; j++) {
        f.set(Ex.subarray((j0 + j) * nx + ci, (j0 + j) * nx + i1), j * bw + bw / 2)
        mirror(f, j)
        r[j] = ea[j + OFF]!
      }
      frameTimes.push(t - tPeak); frames.push(f); incRows.push(r)
    }
    if (acc && k % 4 === 0) {
      const c = Math.cos(w0 * t), d = Math.sin(w0 * t)
      incRe += c * incWave[k]!; incIm += d * incWave[k]!
      for (let j = 0; j < bh; j++) for (let i = bw / 2, p = 4 * (j * bw + i); i < bw; i++, p += 4) {
        // Ey averaged to the place of Ex
        const q = (j0 + j) * nx + i0 + i, e = Ex[q]!, y = (Ey[q]! + Ey[q + 1]! + Ey[q - nx]! + Ey[q - nx + 1]!) / 4
        acc[p]! += c * e; acc[p + 1]! += d * e; acc[p + 2]! += c * y; acc[p + 3]! += d * y
      }
    }
    if (progress && k % 200 === 0) progress(k / steps)
  }

  let enhancementMap: Float32Array | null = null
  if (acc) {
    const n = Math.hypot(incRe, incIm)
    enhancementMap = new Float32Array(bw * bh)
    for (let p = 0; p < enhancementMap.length; p++)
      enhancementMap[p] = Math.hypot(acc[4 * p]!, acc[4 * p + 1]!, acc[4 * p + 2]!, acc[4 * p + 3]!) / n
    for (let j = 0; j < bh; j++) mirror(enhancementMap, j)
  }
  return { dt, steps, tPeak, nx: bw, ny: bh, dx, gapWave, incWave, frameTimes, frames, incRows, enhancementMap }
}

/** Ratio of gap to incident amplitude at one wavelength, and how much the pulse contains of that wavelength. */
export function transfer(r: RunOutput, lambda: number): { enhancement: number; source: number } {
  const w = (2 * Math.PI * C0) / lambda
  let a = 0, b = 0, c = 0, d = 0
  for (let k = 0; k < r.steps; k++) {
    const x = Math.cos(w * (k + 1) * r.dt), y = Math.sin(w * (k + 1) * r.dt)
    a += r.gapWave[k]! * x; b += r.gapWave[k]! * y
    c += r.incWave[k]! * x; d += r.incWave[k]! * y
  }
  return { enhancement: Math.hypot(a, b) / Math.hypot(c, d), source: Math.hypot(c, d) * r.dt }
}
