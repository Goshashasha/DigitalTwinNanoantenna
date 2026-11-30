// The 3D antenna view: geometry, field plane, charges, electrons, cameras and the time line. Renders on demand.
import {
  AmbientLight, ArrowHelper, BoxGeometry, BufferGeometry, DataTexture, DirectionalLight, EdgesGeometry, ExtrudeGeometry,
  LinearFilter, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera,
  PlaneGeometry, Scene, Shape, ShapeGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { REFINED } from '../physics/simulated'
import { RANGES, type FieldLayer, type FieldMap, type Metal, type PhysicsResult, type Provenance } from '../physics/types'
import { activeResult, refine, type AppState, type Store } from '../state'
import { h, ORIGIN, PROVENANCE, setText } from '../ui/dom'
import { foldButton } from '../ui/fold'
import { compress, diverging, DIVERGING, gradient, sequential, SEQUENTIAL } from './colormap'
import { createElectrons, electronCount } from './electrons'
import { triangleOutline } from './geometry'
import { createIntro } from './intro'

export const METALS: Record<Metal, string> = { Au: '#d4a65a', Ag: '#c9cdd2', Cu: '#c47f52', Al: '#a9afb5' }
const UNAVAILABLE = '3D view unavailable in this browser. Charts and controls still work.'
const ELECTRONS = 'Illustration of the emission rate, not trajectories.'
const FS_PER_MS = 0.003 // 30 fs in 10 s

type Kind = AppState['view']['kind']
type CameraId = AppState['view']['camera']
const KINDS: [Kind, string][] = [['shape', 'Shape'], ['field', 'Field'], ['charges', 'Charges']]
const LAYERS: [FieldLayer, string][] = [['total', 'Total'], ['reference', 'Reference'], ['induced', 'Induced'], ['enhancement', 'Enhancement']]
const CAMERAS: [CameraId, string][] = [['perspective', 'Perspective'], ['top', 'Top'], ['gap', 'Gap']]

const geometryOf = (s: AppState) => {
  const design = s.mode === 'experimental' ? s.session.record.design : s.design
  const r = activeResult(s)
  return { gap: r.effectiveGap, radius: r.effectiveRadius, length: design.length, thickness: design.thickness, material: design.material }
}
const timeless = (s: AppState) => s.view.kind === 'field' && s.view.layer === 'enhancement'

/** Text equivalent of the 3D view. */
export function sceneSummary(s: AppState): string {
  const { gap, radius, length, thickness, material } = geometryOf(s)
  const r = activeResult(s)
  const t = `${s.timeFs.toFixed(1)} fs`
  const local = r.localWaveform(s.timeFs)
  const shown =
    s.view.kind === 'shape' ? 'Shape view.'
    : s.view.kind === 'charges' ? `Charges at ${t}: left tip ${local >= 0 ? 'positive' : 'negative'}, right tip ${local >= 0 ? 'negative' : 'positive'}.`
    : `${LAYERS.find(([id]) => id === s.view.layer)![1]} field${s.view.layer === 'enhancement' ? '' : ` at ${t}`}, ${PROVENANCE[r.provenance.field].replace(/^./, (c) => c.toLowerCase())}, peak enhancement ${r.enhancement.toFixed(1)}×.`
  const subject = s.mode === 'experimental' ? 'Model, not measured. Registered geometry' : 'Virtual design'
  return `${subject}: two ${material} triangles, ${gap.toFixed(1)} nm gap, ${length} nm long, ${radius.toFixed(1)} nm tip radius, ${thickness} nm thick, on a waveguide. ${shown}`
}

export interface SimPanel {
  provenance: Provenance
  progress: number | null // 0..1 while a run is in progress
  reason: string | null // why the design on screen has no simulation
  refine: 'none' | 'ready' | 'busy'
  refined: string | null
}

/** What the view says about the simulation of the design on screen. */
export function simPanel(s: AppState): SimPanel {
  const { status, progress, reason, dx, draftEnhancement: draft } = s.sim
  const r = activeResult(s)
  const running = status === 'running'
  const percent = () => (draft! > 0 ? (100 * Math.abs(r.enhancement - draft!)) / draft! : 0)
  return {
    provenance: r.provenance.field,
    progress: running ? progress : null,
    reason: running ? null : reason ?? null,
    refine: running && draft !== null ? 'busy' : status === 'done' && dx !== null && dx > REFINED ? 'ready' : 'none',
    refined: status === 'done' && dx === REFINED && draft !== null
      ? `Refined: ${r.enhancement.toFixed(2)}× (draft ${draft.toFixed(2)}×, ${percent().toFixed(1)} % difference)` : null,
  }
}

/** Badge, progress, reason and Refine, over a corner of the view. It works without WebGL too. */
function simOverlay(store: Store): HTMLElement {
  const badge = h('span', { className: 'badge' })
  const text = h('span', { role: 'status' }) // announced once, not at every step of the bar
  const bar = h('progress', { max: 1, 'aria-label': 'Simulation progress' }) as HTMLProgressElement
  const refined = h('span', { className: 'sim-refined', role: 'status', tabIndex: -1 })
  const button = h('button', { type: 'button', 'data-tour': 'refine', title: 'Computes this design again on a finer mesh, to see how much the mesh changes the result. Takes longer.', onclick: () => refine(store) }, 'Refine')
  const el = h('div', { className: 'overlay sim' }, badge, text, bar, button, refined)
  const update = () => {
    const p = simPanel(store.get())
    badge.dataset.provenance = p.provenance
    badge.title = ORIGIN[p.provenance]
    setText(badge, PROVENANCE[p.provenance])
    setText(text, p.progress !== null ? 'Simulating…' : p.reason ?? '')
    bar.hidden = p.progress === null
    if (p.progress !== null) bar.value = p.progress
    const held = document.activeElement === button
    button.hidden = p.refine === 'none'
    button.setAttribute('aria-disabled', String(p.refine === 'busy'))
    setText(refined, p.refined ?? '')
    if (held && button.hidden) refined.focus() // the button that had the focus is gone
  }
  store.subscribe(update)
  update()
  return el
}

export interface SceneControl { focusStop(i: 0 | 1 | 2 | 3, animate: boolean): void; leaveIntro(): void }

/** Returns null without WebGL; the view selector and the time line work either way. */
export function mountScene(el: HTMLElement, store: Store): SceneControl | null {
  const setView = (patch: Partial<AppState['view']>) => store.set({ view: { ...store.get().view, ...patch } })
  const kinds = KINDS.map(([id, label]) => ({ id, button: h('button', { type: 'button', 'data-tour': `view-${id}`, onclick: () => setView({ kind: id }) }, label) }))
  const layer = h('select', { 'aria-label': 'Field layer', 'data-tour': 'layer' }, ...LAYERS.map(([id, label]) => h('option', { value: id }, label))) as HTMLSelectElement
  layer.addEventListener('change', () => setView({ layer: layer.value as FieldLayer }))
  const cameras = CAMERAS.map(([id, label]) => ({ id, button: h('button', { type: 'button', 'data-tour': `camera-${id}` }, label) }))

  const viewport = h('div', { className: 'viewport' })
  const play = h('button', { type: 'button', 'data-tour': 'play', onclick: () => { if (!timeless(store.get())) store.set({ playing: !store.get().playing }) } })
  const { min, max, step } = RANGES.time
  const time = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': 'Time (fs)', 'data-tour': 'time' }) as HTMLInputElement
  time.addEventListener('input', () => store.set({ timeFs: Number(time.value), playing: false }))
  const clock = h('output', { className: 'clock' })
  const frozen = h('span', { className: 'note' })

  el.append(
    h('div', { className: 'scene-bar' }, foldButton(store, 'scene', el),
      h('div', { role: 'group', 'aria-label': 'View', className: 'segmented' }, ...kinds.map((k) => k.button)), layer,
      h('div', { role: 'group', 'aria-label': 'Camera', className: 'segmented cameras' }, ...cameras.map((c) => c.button))),
    viewport,
    h('div', { className: 'timeline-bar' }, play, time, clock, frozen))

  // time line, with or without 3D
  let playFrame = 0
  let last = 0
  const advance = (now: number) => {
    const s = store.get()
    if (!s.playing) { playFrame = 0; return }
    const elapsed = last ? Math.min(now - last, 100) : 0
    last = now
    const next = s.timeFs + elapsed * FS_PER_MS
    store.set({ timeFs: next > max ? next - (max - min) : next })
    playFrame = requestAnimationFrame(advance)
  }
  const updateBar = () => {
    const s = store.get()
    if (s.playing && timeless(s)) return store.set({ playing: false })
    for (const { id, button } of kinds) button.setAttribute('aria-pressed', String(s.view.kind === id))
    for (const { id, button } of cameras) button.setAttribute('aria-pressed', String(s.view.camera === id))
    layer.hidden = s.view.kind !== 'field'
    layer.value = s.view.layer
    setText(play, s.playing ? 'Pause' : 'Play')
    play.setAttribute('aria-disabled', String(timeless(s)))
    time.disabled = timeless(s)
    time.step = String(activeResult(s).provenance.field === 'simulated' ? 0.5 : step) // one recorded frame per half femtosecond
    time.value = String(s.timeFs)
    setText(clock, `${s.timeFs.toFixed(1)} fs`)
    setText(frozen, timeless(s) ? 'Enhancement does not depend on time' : '')
    if (s.playing && !playFrame) { last = 0; playFrame = requestAnimationFrame(advance) }
  }
  store.subscribe(updateBar)
  updateBar()

  const simulation = simOverlay(store)
  viewport.append(simulation)
  const unavailable = () => {
    viewport.replaceChildren(h('p', { className: 'unavailable' }, UNAVAILABLE), simulation)
    for (const { button } of cameras) button.setAttribute('aria-disabled', 'true')
  }
  const canvas = h('canvas', { tabIndex: 0, role: 'img' }) as HTMLCanvasElement
  let renderer: WebGLRenderer
  try {
    // probed first: three reports a failure on the console before throwing
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('no WebGL 2')
    renderer = new WebGLRenderer({ canvas, antialias: true })
  } catch {
    unavailable()
    return null
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor('#17191c')

  const scene = new Scene()
  const sun = new DirectionalLight('#ffffff', 2.2)
  sun.position.set(-250, -350, 500)
  scene.add(new AmbientLight('#ffffff', 1.3), sun)

  const waveguide = new Mesh(new BoxGeometry(520, 900, 60), new MeshStandardMaterial({ color: '#35546b', roughness: 0.7 }))
  const propagation = new ArrowHelper(new Vector3(0, 1, 0), new Vector3(), 55, '#cfe8f8', 18, 11)
  scene.add(waveguide, propagation)

  const metal = new MeshStandardMaterial({ metalness: 0.45, roughness: 0.4 })
  const edge = new LineBasicMaterial({ color: '#2b2013' })
  const triangles = ([1, -1] as const).map((side) => ({ side, mesh: new Mesh(new BufferGeometry(), metal), lines: new LineSegments(new BufferGeometry(), edge) }))
  for (const t of triangles) scene.add(t.mesh, t.lines)

  // field plane at mid-thickness, sized for the map it shows: an estimate and each simulation have their own grid
  let values = new Float32Array(0)
  let texels = new Uint8Array(0)
  let texture: DataTexture | undefined
  let sizedFor = ''
  const plane = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ transparent: true, toneMapped: false }))
  scene.add(plane)
  const fit = ({ nx, ny, width, height }: FieldMap) => {
    const next = `${nx}|${ny}|${width}|${height}`
    if (next === sizedFor) return
    sizedFor = next
    values = new Float32Array(nx * ny)
    texels = new Uint8Array(nx * ny * 4)
    texture?.dispose()
    texture = new DataTexture(texels, nx, ny)
    texture.colorSpace = SRGBColorSpace
    texture.magFilter = texture.minFilter = LinearFilter
    plane.geometry.dispose()
    plane.geometry = new PlaneGeometry(width, height)
    plane.material.map = texture
    plane.material.needsUpdate = true
    canvas.dataset.field = next // read by the browser tests
  }
  const signedScale = Array.from({ length: 256 }, (_, i) => diverging(i / 127.5 - 1))
  const plainScale = Array.from({ length: 256 }, (_, i) => sequential(i / 255))

  // coloured overlay on the top face of each tip
  const charges = ([-1, 1] as const).map((side) => {
    const tip = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ transparent: true, toneMapped: false }))
    scene.add(tip)
    return { side, tip }
  })
  const electrons = createElectrons()
  scene.add(electrons.object)
  // transparent so that it is drawn after the field plane
  const dimensions = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true }))
  dimensions.renderOrder = 4
  scene.add(dimensions)

  // overlays
  const labels = h('div', { className: 'overlay labels' })
  const tag = (className: string) => { const node = h('span', { className }); labels.append(node); return node }
  const gapLabel = tag('label3d'), scaleLabel = tag('label3d'), lightLabel = tag('label3d'), signs = [tag('label3d sign'), tag('label3d sign')]
  setText(lightLabel, 'Light in the waveguide')
  const legend = h('div', { className: 'overlay legend' })
  const note = h('p', { className: 'overlay scene-note' })
  viewport.append(canvas, labels, legend, note, simulation) // after the canvas: Refine takes the clicks
  const anchors = new Map<HTMLElement, Vector3>()

  // cameras: perspective and gap share the first, top is orthographic and measures
  const perspective = new PerspectiveCamera(35, 1, 1, 20000)
  perspective.up.set(0, 0, 1)
  const orthographic = new OrthographicCamera(-1, 1, 1, -1, 1, 5000)
  const orbit = new OrbitControls(perspective, canvas)
  const pan = new OrbitControls(orthographic, canvas)
  pan.enableRotate = false
  const active = () => (store.get().view.camera === 'top' ? orthographic : perspective)
  const controls = () => (store.get().view.camera === 'top' ? pan : orbit)

  let journey: ReturnType<typeof createIntro> | undefined // built when the introduction first opens
  let touring = false
  let frames = 0
  let pending = 0
  let lost = false
  const size = new Vector2()
  const draw = () => {
    pending = 0
    if (lost) return
    if (touring) {
      const travelling = journey!.frame(performance.now())
      renderer.render(journey!.scene, journey!.camera)
      canvas.dataset.frames = String(++frames)
      if (travelling) render()
      return
    }
    renderer.render(scene, active())
    renderer.getSize(size)
    for (const [node, at] of anchors) {
      const p = at.clone().project(active())
      const half = Math.abs(p.x) < 1 ? node.offsetWidth / 2 + 4 : -Infinity // whole beside the edges while its point is in view
      const x = Math.min(size.x - half, Math.max(half, ((p.x + 1) / 2) * size.x))
      node.style.transform = `translate(${x}px, ${((1 - p.y) / 2) * size.y}px) translate(-50%, -50%)`
    }
    canvas.dataset.frames = String(++frames)
  }
  const render = () => { if (!pending) pending = requestAnimationFrame(draw) }
  orbit.addEventListener('change', render)
  pan.addEventListener('change', render)

  const tipLength = (length: number, radius: number) => Math.min(length, Math.max(30, radius * 4))
  const extent = () => {
    const g = geometryOf(store.get())
    const outline = triangleOutline(g.gap, g.length, g.radius, 1)
    return { ...g, half: outline[0]![1], span: g.gap + 2 * g.length }
  }
  const frustum = () => {
    const { span, half } = extent()
    const aspect = size.x / Math.max(1, size.y)
    const tall = Math.max(half + 62, (span * 0.58) / aspect)
    orthographic.left = -tall * aspect; orthographic.right = tall * aspect; orthographic.top = tall; orthographic.bottom = -tall
    orthographic.updateProjectionMatrix()
  }
  const preset = (id: CameraId) => {
    const { span, half, gap, radius } = extent()
    orbit.enabled = id !== 'top'
    pan.enabled = id === 'top'
    if (id === 'top') {
      orthographic.position.set(0, 0, 1000); orthographic.zoom = 1; pan.target.set(0, 0, 0)
      frustum(); pan.update()
    } else {
      const tangent = Math.tan((perspective.fov * Math.PI) / 360)
      const distance = id === 'gap'
        ? Math.max(115, (gap + 8 * radius) * 2.2)
        : Math.max(150, (span * 0.62) / (tangent * perspective.aspect), (half + 75) / tangent)
      perspective.position.set(0, -distance * 0.62, distance * 0.79); orbit.target.set(0, 0, 0)
      orbit.update()
    }
    dimensionLines()
    render()
  }

  /** Gap dimension and scale bar, drawn in the scene and labelled on top of it. */
  const dimensionLines = () => {
    const { gap, radius, half, length, thickness } = extent()
    const close = store.get().view.camera === 'gap'
    const z = thickness / 2 + 1
    const under = 2 * radius + 8
    const bar = close ? 10 : 100
    const barY = close ? -under : -(half + 28)
    const barX = close ? -45 : 0 // beside the gap when zoomed in, below the antenna otherwise
    const segment = (x1: number, y1: number, x2: number, y2: number) => [new Vector3(x1, y1, z), new Vector3(x2, y2, z)]
    dimensions.geometry.dispose()
    dimensions.geometry = new BufferGeometry().setFromPoints([
      ...segment(-gap / 2, -under, gap / 2, -under), ...segment(-gap / 2, -2, -gap / 2, -under - 4), ...segment(gap / 2, -2, gap / 2, -under - 4),
      ...segment(barX - bar / 2, barY, barX + bar / 2, barY),
      ...segment(barX - bar / 2, barY - 3, barX - bar / 2, barY + 3), ...segment(barX + bar / 2, barY - 3, barX + bar / 2, barY + 3),
    ])
    setText(gapLabel, `${gap.toFixed(1)} nm gap`)
    setText(scaleLabel, `${bar} nm`)
    anchors.set(gapLabel, new Vector3(0, -under - (close ? 6 : 16), z))
    anchors.set(scaleLabel, new Vector3(barX, barY - (close ? 6 : 16), z))
    propagation.position.set(-130, -(half + 62), -thickness / 2 + 1)
    lightLabel.hidden = close
    anchors.set(lightLabel, new Vector3(-212, -(half + 34), -thickness / 2))
    const middle = gap / 2 + tipLength(length, radius) / 2
    signs.forEach((node, i) => anchors.set(node, new Vector3((i ? 1 : -1) * middle, close ? radius + 12 : radius + 34, z)))
  }

  let built = ''
  let painted: [PhysicsResult, FieldLayer, number] | undefined
  let camera: CameraId | undefined
  let peaks: { of: PhysicsResult; field: number; emission: number } | undefined
  let described = ''
  const update = () => {
    const s = store.get()
    const r = activeResult(s)
    const { gap, radius, length, thickness, material } = geometryOf(s)
    const shape = `${gap}|${length}|${radius}|${thickness}`
    metal.color.set(METALS[material])
    if (shape !== built) {
      built = shape
      waveguide.position.z = -thickness / 2 - 30
      for (const t of triangles) {
        const outline = triangleOutline(gap, length, radius, t.side).map(([x, y]) => new Vector2(x, y))
        const geometry = new ExtrudeGeometry(new Shape(outline), { depth: thickness, bevelEnabled: false }).translate(0, 0, -thickness / 2)
        t.mesh.geometry.dispose(); t.mesh.geometry = geometry
        t.lines.geometry.dispose(); t.lines.geometry = new EdgesGeometry(geometry, 30)
      }
      for (const { side, tip } of charges) {
        const outline = triangleOutline(gap, tipLength(length, radius), radius, side).map(([x, y]) => new Vector2(x, y))
        tip.geometry.dispose()
        tip.geometry = new ShapeGeometry(new Shape(outline))
        tip.position.z = thickness / 2 + 0.3
      }
      dimensionLines()
      frustum()
    }
    if (s.view.camera !== camera) { camera = s.view.camera; preset(camera) }

    plane.visible = s.view.kind === 'field'
    if (plane.visible && (!painted || painted[0] !== r || painted[1] !== s.view.layer || (s.view.layer !== 'enhancement' && painted[2] !== s.timeFs))) {
      painted = [r, s.view.layer, s.timeFs]
      fit(r.field)
      r.field.sample(s.view.layer, s.timeFs, values)
      const top = r.field.max[s.view.layer]
      const signed = s.view.layer !== 'enhancement'
      // an enhancement scale runs from 1: below it, or with no peak above it, there is nothing to colour
      for (let k = 0; k < values.length; k++) {
        const strength = compress(signed ? values[k]! / (top || 1) : top > 1 ? Math.max(0, values[k]! - 1) / (top - 1) : 0)
        const unit = signed ? (strength + 1) / 2 : strength
        const [red, green, blue] = (signed ? signedScale : plainScale)[Math.round(Math.min(1, Math.max(0, unit)) * 255)]!
        texels[4 * k] = red; texels[4 * k + 1] = green; texels[4 * k + 2] = blue; texels[4 * k + 3] = 60 + Math.round(195 * Math.min(1, 1.6 * Math.abs(strength)))
      }
      texture!.needsUpdate = true
    }

    if (peaks?.of !== r) {
      peaks = { of: r, field: 0, emission: 0 }
      for (let t = min; t <= max; t += 0.1) {
        const e = r.emission(t)
        peaks.field = Math.max(peaks.field, Math.abs(r.localWaveform(t)))
        peaks.emission = Math.max(peaks.emission, e.forward, e.reverse)
      }
    }
    const local = r.localWaveform(s.timeFs)
    const charge = peaks.field > 0 ? local / peaks.field : Math.sign(local) // -1..1; positive field leaves the left tip positive
    for (const [i, { side, tip }] of charges.entries()) {
      const q = -side * charge
      tip.visible = s.view.kind === 'charges'
      const [red, green, blue] = diverging(q >= 0 ? 0.5 : -0.5)
      tip.material.color.setRGB(red / 255, green / 255, blue / 255, SRGBColorSpace)
      tip.material.opacity = 0.2 + 0.8 * Math.abs(q)
      signs[i]!.hidden = !tip.visible || Math.abs(q) < 0.05
      setText(signs[i]!, q >= 0 ? '+' : '−')
      signs[i]!.dataset.sign = q >= 0 ? 'positive' : 'negative'
    }

    const crossing = s.view.kind === 'charges' || (s.view.kind === 'field' && !timeless(s))
    electrons.object.visible = crossing
    if (crossing) {
      const { count, direction } = electronCount(r.emission(s.timeFs), peaks.emission)
      electrons.update(count, direction, gap, radius, thickness, s.timeFs)
    }

    setText(note, crossing ? ELECTRONS : '')
    note.hidden = !crossing
    legend.hidden = s.view.kind === 'shape'
    const key = `${s.view.kind}|${s.view.layer}|${r.field.max[s.view.layer]}|${r.provenance.field}`
    if (key !== described) { described = key; legend.replaceChildren(...legendFor(s, r)) }
    canvas.setAttribute('aria-label', `${sceneSummary(s)} Arrow keys orbit, plus and minus zoom, double-click resets.`)
    render()
  }

  for (const { id, button } of cameras)
    button.addEventListener('click', () => { if (lost) return; setView({ camera: id }); preset(id) })
  canvas.addEventListener('dblclick', () => preset(store.get().view.camera))
  canvas.addEventListener('keydown', (e) => {
    const turn: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const zoom = e.key === '+' || e.key === '=' ? 0.85 : e.key === '-' ? 1 / 0.85 : 0
    const move = turn[e.key]
    if (!move && !zoom) return
    e.preventDefault()
    if (active() === orthographic) {
      if (zoom) orthographic.zoom /= zoom
      else {
        const step = 20 / orthographic.zoom
        const shift = new Vector3(move![0] * step, -move![1] * step, 0)
        orthographic.position.add(shift); pan.target.add(shift)
      }
      orthographic.updateProjectionMatrix()
    } else {
      const offset = perspective.position.clone().sub(orbit.target)
      const distance = offset.length() * (zoom || 1)
      const azimuth = Math.atan2(offset.y, offset.x) + (move?.[0] ?? 0) * 0.09
      const polar = Math.min(Math.PI - 0.05, Math.max(0.05, Math.acos(offset.z / offset.length()) + (move?.[1] ?? 0) * 0.09))
      perspective.position.set(Math.sin(polar) * Math.cos(azimuth), Math.sin(polar) * Math.sin(azimuth), Math.cos(polar))
        .multiplyScalar(distance).add(orbit.target)
    }
    controls().update()
    render()
  })
  canvas.addEventListener('webglcontextlost', () => { lost = true; unavailable() })

  let sized = false
  new ResizeObserver(() => {
    const { clientWidth, clientHeight } = viewport
    if (lost || !clientWidth || !clientHeight) return
    renderer.setSize(clientWidth, clientHeight, false)
    size.set(clientWidth, clientHeight)
    perspective.aspect = clientWidth / clientHeight
    perspective.updateProjectionMatrix()
    if (journey) { journey.camera.aspect = perspective.aspect; journey.camera.updateProjectionMatrix() }
    // the first fit needs the real aspect ratio; later resizes keep the user's viewpoint
    if (touring) frustum()
    else if (!sized) { sized = true; preset(store.get().view.camera) } else frustum()
    draw()
  }).observe(viewport)
  store.subscribe(() => { if (!lost) update() })
  update()

  return {
    focusStop(i, animate) {
      if (!journey) {
        journey = createIntro()
        journey.camera.aspect = perspective.aspect
        journey.camera.updateProjectionMatrix()
      }
      touring = true
      journey.go(i, animate)
      render()
    },
    leaveIntro() {
      if (!touring) return
      touring = false
      sized = false // fit again once the view is back to its place
      preset(store.get().view.camera)
    },
  }
}

function legendFor(s: AppState, r: PhysicsResult): HTMLElement[] {
  if (s.view.kind === 'shape') return []
  if (s.view.kind === 'charges')
    return [h('strong', {}, 'Surface charge'), h('span', {}, '+ and − follow the sign of the local field')]
  const signed = s.view.layer !== 'enhancement'
  const top = signed ? r.field.max[s.view.layer] : Math.max(1, r.field.max[s.view.layer])
  const bar = h('span', { className: 'ramp', title: 'Square-root color scale' })
  bar.style.background = gradient(signed ? DIVERGING : SEQUENTIAL)
  // on a square-root scale, half of the bar is a quarter of the peak
  const ticks = signed
    ? [`−${top.toFixed(1)}`, `−${(top / 4).toFixed(1)}`, '0', `+${(top / 4).toFixed(1)}`, `+${top.toFixed(1)}`]
    : ['1', `${(1 + (top - 1) / 4).toFixed(1)}`, `${top.toFixed(1)}`]
  return [
    h('strong', {}, signed ? `${LAYERS.find(([id]) => id === s.view.layer)![1]} field (${r.units.field === 'normalized' ? 'normalized to the incident peak' : r.units.field})` : 'Enhancement (×)'),
    bar, h('span', { className: 'ticks' }, ...ticks.map((t) => h('span', {}, t))),
  ]
}
