// Colour scales of the field plane, 0..255 per channel.
type RGB = [number, number, number]

// negative to positive through dark: no gold, which is reserved to the metal
export const DIVERGING: RGB[] = [[95, 170, 255], [45, 120, 240], [44, 44, 44], [225, 55, 75], [255, 214, 222]]
export const SEQUENTIAL: RGB[] = [[30, 34, 40], [40, 100, 150], [110, 190, 225], [226, 247, 255]] // one hue, dark to light

function along(stops: RGB[], t: number): RGB {
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(x))
  const f = x - i
  return stops[i]!.map((v, c) => Math.round(v + (stops[i + 1]![c]! - v) * f)) as RGB
}

/** Square-root scale: keeps the sign, and a field 20 times weaker than the peak still shows. */
export const compress = (unit: number) => Math.sign(finite(unit)) * Math.sqrt(Math.min(1, Math.abs(finite(unit))))

const finite = (v: number) => (Number.isNaN(v) ? 0 : v)
export const diverging = (v: number): RGB => along(DIVERGING, (Math.min(1, Math.max(-1, finite(v))) + 1) / 2)
export const sequential = (v: number): RGB => along(SEQUENTIAL, finite(v))

export const gradient = (stops: RGB[]) => `linear-gradient(90deg, ${stops.map((s) => `rgb(${s.join(',')})`).join(', ')})`
