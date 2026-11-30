// The scale journey of the introduction. Eight decades exceed float precision in one coordinate system, so
// each stop is its own group in its own units; travelling scales one group away while the next one grows.
import {
  AdditiveBlending, AmbientLight, BoxGeometry, BufferGeometry, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Float32BufferAttribute,
  Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Points, PointsMaterial, Scene, Shape, SphereGeometry, Vector2,
} from 'three'
import { DEFAULT_DESIGN } from '../physics/types'
import { triangleOutline } from './geometry'

const TRAVEL_MS = 1200
const GOLD = '#d4a65a'
const LIGHT = '#8fe3ff'

type XYZ = [number, number, number]
const solid = (color: string) => new MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.2 })
const glow = (color: string, opacity: number) => new MeshBasicMaterial({ color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false })

function box(group: Group, size: XYZ, at: XYZ, color: string, material: MeshStandardMaterial | MeshBasicMaterial = solid(color)) {
  const mesh = new Mesh(new BoxGeometry(...size), material)
  mesh.position.set(...at)
  group.add(mesh)
  return mesh
}
function sphere(group: Group, radius: number, at: XYZ, material: MeshBasicMaterial) {
  const mesh = new Mesh(new SphereGeometry(radius, 48, 32), material)
  mesh.position.set(...at)
  group.add(mesh)
}
function bowtie(group: Group, scale: number, z: number) {
  for (const side of [1, -1] as const) {
    const outline = triangleOutline(10, 220, 4, side).map(([x, y]) => new Vector2(x * scale, y * scale))
    const mesh = new Mesh(new ExtrudeGeometry(new Shape(outline), { depth: DEFAULT_DESIGN.thickness * scale, bevelEnabled: false }), solid(GOLD))
    mesh.position.z = z
    group.add(mesh)
  }
}

/** Bench, laser, beam and chip holder: about 1 m. */
function lab() {
  const g = new Group()
  box(g, [220, 100, 8], [0, 0, -14], '#59616b')
  for (const x of [-100, 100]) for (const y of [-40, 40]) box(g, [8, 8, 40], [x, y, -38], '#3c434b')
  box(g, [64, 34, 26], [-66, 0, 3], '#8c5252')
  const lens = new Mesh(new CylinderGeometry(7, 7, 8, 24), solid('#c9cdd2'))
  lens.rotation.z = Math.PI / 2
  lens.position.set(-30, 0, 4)
  g.add(lens)
  box(g, [100, 1.6, 1.6], [24, 0, 4], LIGHT, glow(LIGHT, 0.95))
  box(g, [10, 10, 12], [78, 0, -4], '#9aa3ad')
  box(g, [4, 24, 24], [76, 0, 8], '#2f6b52')
  return g
}

/** A circuit with traces and the waveguide that brings the light: about 1 mm. */
function chip() {
  const g = new Group()
  box(g, [170, 130, 8], [0, 0, -8], '#2c4a40')
  box(g, [40, 40, 6], [36, 22, -1], '#59616b')
  for (const [x, y, w, d] of [[-40, 40, 70, 3], [-6, 31, 3, 21], [36, -22, 3, 48], [60, -45, 48, 3], [-55, -38, 3, 40], [-30, -20, 52, 3]] as const)
    box(g, [w, d, 2], [x, y, -3], GOLD)
  box(g, [170, 7, 2], [0, 0, -3], '#4f7f99')
  box(g, [70, 3, 2], [-50, 0, -2], LIGHT, glow(LIGHT, 0.9))
  sphere(g, 5, [6, 0, -1], glow(LIGHT, 0.8))
  return g
}

/** The waveguide with the antenna across it: about 1 µm. */
function crossing() {
  const g = new Group()
  box(g, [90, 230, 18], [0, 0, -14], '#35546b')
  bowtie(g, 0.17, -5)
  for (const [y, opacity] of [[-72, 0.35], [-56, 0.55], [-40, 0.35]] as const) box(g, [74, 5, 2], [0, y, -3], LIGHT, glow(LIGHT, opacity))
  return g
}

/** The two tips, the concentrated field and electrons crossing: about 10 nm. */
function gap() {
  const g = new Group()
  box(g, [520, 520, 20], [0, 0, -70], '#35546b')
  bowtie(g, 5, -50)
  for (const [radius, opacity] of [[11, 0.35], [18, 0.2], [27, 0.12], [36, 0.07]] as const) sphere(g, radius, [0, 0, 50], glow('#ffc470', opacity))
  const points = Array.from({ length: 16 }, (_, i) => [(((i * 0.618) % 1) - 0.5) * 46, (((i * 0.382) % 1) - 0.5) * 30, 52 + ((i * 0.755) % 1) * 14]).flat()
  g.add(new Points(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3)),
    new PointsMaterial({ color: '#ffffff', size: 4, sizeAttenuation: false })))
  g.position.z = -62 // the gap, not the substrate, in the middle of the picture
  return g
}

export function createIntro() {
  const scene = new Scene()
  const sun = new DirectionalLight('#ffffff', 2.2)
  sun.position.set(-150, -250, 300)
  scene.add(new AmbientLight('#ffffff', 1.3), sun)
  const stops = [lab(), chip(), crossing(), gap()].map((content) => {
    const holder = new Group()
    holder.add(content)
    holder.visible = false
    scene.add(holder)
    return holder
  })
  const camera = new PerspectiveCamera(35, 1, 1, 5000)
  camera.up.set(0, 0, 1)
  camera.position.set(0, -300, 220)
  camera.lookAt(0, 0, -45) // keeps the subject above the text card

  const fade = (group: Group, opacity: number) => group.traverse((node) => {
    const material = (node as Mesh).material as MeshStandardMaterial | undefined
    if (!material) return
    material.userData.opacity ??= material.opacity
    material.userData.transparent ??= material.transparent
    material.transparent = material.userData.transparent || opacity < 1
    material.opacity = material.userData.opacity * opacity
    material.needsUpdate = true
  })
  const place = (group: Group, scale: number, opacity: number) => {
    group.visible = opacity > 0
    group.scale.setScalar(scale)
    fade(group, opacity)
  }

  let current = 0
  let travel: { from: number; to: number; start: number } | undefined
  const settle = () => { travel = undefined; stops.forEach((g, i) => place(g, 1, i === current ? 1 : 0)) }

  return {
    scene,
    camera,
    go(to: number, animate: boolean) {
      const from = current
      current = to
      if (!animate || from === to) return settle()
      settle()
      travel = { from, to, start: performance.now() }
    },
    /** Applies the transforms of this instant. True while still travelling. */
    frame(now: number): boolean {
      if (!travel) return false
      const t = Math.min(1, Math.max(0, (now - travel.start) / TRAVEL_MS))
      if (t >= 1) { settle(); return false }
      const eased = t * t * (3 - 2 * t)
      const inward = travel.to > travel.from // going to a smaller scale
      const old = stops[travel.from]!, next = stops[travel.to]!
      place(old, inward ? 1 + 6 * eased : 1 - 0.96 * eased, 1 - eased)
      place(next, inward ? 0.04 + 0.96 * eased : 7 - 6 * eased, eased)
      return true
    },
  }
}
