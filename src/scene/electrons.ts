// Electrons crossing the gap: an illustration of the emission rate, not trajectories.
import { BufferAttribute, BufferGeometry, DataTexture, Points, PointsMaterial } from 'three'

const MAX = 24

export function electronCount(e: { forward: number; reverse: number }, peak: number): { count: number; direction: 1 | -1 | 0 } {
  const count = peak > 0 ? Math.min(MAX, Math.round((MAX * Math.max(e.forward, e.reverse)) / peak)) : 0
  return { count, direction: count === 0 ? 0 : e.forward >= e.reverse ? 1 : -1 }
}

const fraction = (v: number) => v - Math.floor(v)

export function createElectrons() {
  const positions = new BufferAttribute(new Float32Array(MAX * 3), 3)
  const geometry = new BufferGeometry().setAttribute('position', positions)
  // a round white dot, so that the points do not read as squares
  const pixels = new Uint8Array(16 * 16 * 4).map((_, i) => {
    const x = (Math.floor(i / 4) % 16) - 7.5, y = Math.floor(i / 64) - 7.5
    return i % 4 < 3 || Math.hypot(x, y) < 7.5 ? 255 : 0
  })
  const dot = new DataTexture(pixels, 16, 16)
  dot.needsUpdate = true
  const material = new PointsMaterial({ color: '#d8f4ff', size: 6, sizeAttenuation: false, depthTest: false, transparent: true, map: dot, alphaTest: 0.5 })
  const object = new Points(geometry, material)
  object.renderOrder = 3
  object.frustumCulled = false
  return {
    object,
    /** Forward emission (field along +x) pulls electrons out of the right tip: they travel toward -x. */
    update(count: number, direction: 1 | -1 | 0, gap: number, radius: number, thickness: number, timeFs: number) {
      for (let i = 0; i < count; i++) {
        const progress = fraction(i * 0.618 + timeFs * 0.8)
        positions.setXYZ(i, direction * gap * (0.5 - progress), (fraction(i * 0.382) - 0.5) * 1.6 * radius, (fraction(i * 0.755) - 0.5) * 0.8 * thickness)
      }
      positions.needsUpdate = true
      geometry.setDrawRange(0, count)
    },
  }
}
