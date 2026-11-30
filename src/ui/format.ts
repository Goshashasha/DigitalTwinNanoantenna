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
