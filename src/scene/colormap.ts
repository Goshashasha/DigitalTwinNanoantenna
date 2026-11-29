// Colour scales of the field plane, 0..255 per channel.
type RGB = [number, number, number]

export const DIVERGING: RGB[] = [[76, 141, 255], [84, 84, 84], [255, 196, 112]] // negative, neutral, positive
export const SEQUENTIAL: RGB[] = [[30, 34, 40], [40, 100, 150], [110, 190, 225], [226, 247, 255]] // one hue, dark to light

function along(stops: RGB[], t: number): RGB {
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(x))
  const f = x - i
  return stops[i]!.map((v, c) => Math.round(v + (stops[i + 1]![c]! - v) * f)) as RGB
}

const finite = (v: number) => (Number.isNaN(v) ? 0 : v)
export const diverging = (v: number): RGB => along(DIVERGING, (Math.min(1, Math.max(-1, finite(v))) + 1) / 2)
export const sequential = (v: number): RGB => along(SEQUENTIAL, finite(v))

export const gradient = (stops: RGB[]) => `linear-gradient(90deg, ${stops.map((s) => `rgb(${s.join(',')})`).join(', ')})`
