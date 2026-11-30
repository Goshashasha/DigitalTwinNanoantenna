// Numbers with their unit. No DOM.
const UNITS: [name: string, inPicoamps: number][] = [['µA', 1e6], ['nA', 1e3], ['pA', 1], ['fA', 1e-3], ['aA', 1e-6]]

/** A current given in pA, three significant digits, in the unit that suits it. */
export function formatCurrent(pA: number): string {
  if (pA === 0) return '0 pA'
  const size = Number(Math.abs(pA).toPrecision(3))
  if (size < 1e-6) return 'below 1 aA'
  const [name, unit] = UNITS.find(([, u]) => size >= u)!
  return `${pA < 0 ? '−' : ''}${Number((size / unit).toPrecision(3))} ${name}`
}

/** A plain number of any size: it reads 0 only when it is 0. */
export const formatNumber = (v: number) =>
  v === 0 ? '0' : Math.abs(v) >= 1e4 || Math.abs(v) < 1e-3 ? v.toExponential(1) : String(Number(v.toPrecision(3)))

/** A ratio 0..1 in percent. */
export const formatShare = (share: number) =>
  share === 0 ? '0 %' : share < 1e-5 ? 'below 0.001 %' : `${Number((share * 100).toPrecision(2))} %`

/** A ratio as a power of ten, the way the literature gives it. */
export function formatPower(x: number): string {
  if (x === 0) return '0'
  const [mantissa, exponent] = x.toExponential(1).split('e')
  return `${mantissa} × 10${[...String(Number(exponent))].map((c) => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)])).join('')}`
}
