// Antenna shape in nm: axis along x, gap centred on the origin.
export const THICKNESS = 20 // nm, Yang 2020
export const HALF_ANGLE = Math.atan(0.58)

/** One triangle: base corner, rounded tip (a circle tangent to both sides, reaching gap/2), base corner. */
export function triangleOutline(gap: number, length: number, radius: number, side: 1 | -1): [number, number][] {
  const tip = gap / 2
  const base = tip + length
  const centre = tip + radius
  const apex = centre - radius / Math.sin(HALF_ANGLE)
  const half = (base - apex) * Math.tan(HALF_ANGLE)
  const arc = Array.from({ length: 25 }, (_, i): [number, number] => {
    const angle = Math.PI / 2 + HALF_ANGLE + (i / 24) * (Math.PI - 2 * HALF_ANGLE)
    return [centre + radius * Math.cos(angle), radius * Math.sin(angle)]
  })
  return ([[base, half], ...arc, [base, -half]] as [number, number][]).map(([x, y]) => [side * x, y])
}
