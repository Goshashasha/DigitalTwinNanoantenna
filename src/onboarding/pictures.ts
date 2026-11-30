// Small drawings of the tutorial steps: constant SVG, coloured by the .picture classes of styles.css.
export type Picture = keyof typeof DRAWINGS

/** The two triangles. tip > 0 rounds them, as wear does. */
const bow = (x: number, y: number, gap: number, length: number, tip = 0) => {
  const side = (s: 1 | -1) => {
    const near = x + (s * gap) / 2, far = near + s * length
    const inner = tip ? `L${near + s * tip} ${y - tip}Q${near - s * tip * 0.4} ${y} ${near + s * tip} ${y + tip}` : `L${near} ${y}`
    return `M${far} ${y - 17}${inner}L${far} ${y + 17}Z`
  }
  return `<path class="gold" d="${side(-1)}${side(1)}"/>`
}
const glow = (x: number, y: number, r: number) => `<circle class="glow" cx="${x}" cy="${y}" r="${r}"/><circle class="glow" cx="${x}" cy="${y}" r="${r * 0.55}"/>`
const arrow = (x: number, y: number) => `<path class="line" d="M${x} ${y}h22m-6 -5l6 5l-6 5"/>`
const text = (x: number, y: number, s: string) => `<text x="${x}" y="${y}">${s}</text>`
/** A pulse of light: oscillations under a bell. */
const pulse = (x: number, y: number, half: number) => {
  let d = ''
  for (let i = -half; i <= half; i++) d += `${d ? 'L' : 'M'}${x + i} ${(y - 26 * Math.exp(-((i / (half * 0.45)) ** 2)) * Math.cos(i / 3)).toFixed(1)}`
  return `<path class="predicted" d="${d}"/>`
}
const axes = (x: number, y: number, w: number) => `<path class="faint" d="M${x} ${y - 44}V${y}H${x + w}"/>`
/** A response curve whose best point is at x + at. */
const peak = (x: number, y: number, w: number, at: number, cls = 'predicted') =>
  `<path class="${cls}" d="M${x} ${y}C${x + at - 14} ${y - 4} ${x + at - 12} ${y - 34} ${x + at} ${y - 34}S${x + at + 14} ${y - 4} ${x + w} ${y - 3}"/>`
const laser = (x: number, y: number) => `<path class="measured" d="M${x} ${y}V${y - 42}"/>`
const wave = (x: number, height: number, cls: string) => `<path class="${cls}" d="M${x} 46q13 ${-height} 26 0t26 0t26 0"/>`
/** The page, with one of its four panel buttons pressed. */
const page = (tab: number) => {
  const tabs = [0, 1, 2, 3].map((i) => `<rect class="${i === tab ? 'lit' : 'box'}" x="${124 + i * 19}" y="11" width="16" height="9"/>`).join('')
  return `<rect class="box" x="60" y="8" width="144" height="74"/><path class="faint" d="M60 24H204M96 24V82"/>${tabs}<rect class="lit" x="162" y="27" width="39" height="52"/>`
}
const level = (y: number, w: number, cls: string, label: string) =>
  `${text(14, y + 11, label)}<rect class="box" x="92" y="${y}" width="150" height="14"/><rect class="${cls}" x="92" y="${y}" width="${w}" height="14"/>`
/** The phase dial with its tolerance, the needle at some angle from the target. */
const dial = (degrees: number) => {
  const at = (a: number, r: number) => `${(62 + r * Math.sin((a * Math.PI) / 180)).toFixed(1)} ${(46 - r * Math.cos((a * Math.PI) / 180)).toFixed(1)}`
  return `<circle class="faint" cx="62" cy="46" r="36"/><path class="band" d="M62 46L${at(-24, 36)}A36 36 0 0 1 ${at(24, 36)}Z"/><path class="measured" d="M62 46L${at(degrees, 35)}"/>`
}

const DRAWINGS = {
  play: `<path class="lit" d="M24 26v40l32 -20z"/>${pulse(162, 46, 92)}`,
  field: bow(132, 46, 10, 80) + glow(132, 46, 20) + text(160, 24, 'strongest here'),
  loop: [0, 1, 2, 3, 4].map((i) => `<rect class="${i ? 'box' : 'lit'}" x="${8 + i * 52}" y="26" width="40" height="22"/>${i < 4 ? `<path class="line" d="M${48 + i * 52} 37h12"/>` : ''}`).join('')
    + '<path class="faint" d="M236 48v20H28V48"/>',
  spectrum: axes(24, 82, 216) + peak(24, 82, 216, 160) + laser(90, 82) + text(70, 34, 'laser') + text(196, 48, 'best'),
  numbers: page(1),
  help: page(3),
  length: bow(62, 18, 6, 48) + axes(16, 88, 92) + peak(16, 88, 92, 72) + laser(52, 88) + arrow(121, 46)
    + bow(204, 18, 6, 24) + axes(158, 88, 92) + peak(158, 88, 92, 36) + laser(194, 88),
  gap: bow(62, 46, 26, 40) + glow(62, 46, 5) + arrow(121, 46) + bow(204, 46, 6, 48) + glow(204, 46, 18),
  reference: axes(40, 82, 190) + peak(40, 82, 190, 60, 'ghost') + peak(40, 82, 190, 132) + text(74, 32, 'reference') + text(176, 36, 'now'),
  wear: bow(60, 46, 6, 46) + arrow(121, 46) + bow(206, 46, 20, 40, 8),
  ageing: axes(40, 78, 190) + '<path class="predicted" d="M40 40C90 42 104 74 146 74S200 68 226 62"/>' + text(60, 34, 'signal') + text(202, 90, 'wear'),
  duration: pulse(62, 46, 56) + arrow(124, 46) + pulse(206, 46, 24),
  cep: axes(40, 80, 190) + '<path class="predicted" d="M40 58C58 24 76 24 94 58S130 92 148 58S184 24 202 58"/>' + text(52, 24, 'current follows the phase'),
  connect: bow(190, 46, 8, 44) + '<rect class="lit" x="26" y="32" width="54" height="28"/><path class="line" d="M80 46H136m-7 -6l7 6l-7 6"/>' + text(38, 50, 'twin'),
  start: '<path class="lit" d="M30 26v40l32 -20z"/>' + wave(104, 50, 'measured') + wave(182, 50, 'measured'),
  within: dial(13) + text(116, 42, 'inside the tolerance:') + text(116, 60, 'nothing to do'),
  outside: dial(60) + text(116, 42, 'outside:') + text(116, 60, 'the twin corrects'),
  warning: level(22, 116, 'warn', 'sensitivity') + '<path class="line" d="M214 14v30"/>' + text(124, 64, 'under the warning level'),
  calibrate: wave(14, 70, 'predicted') + wave(14, 36, 'measured') + arrow(116, 46) + wave(164, 36, 'predicted') + wave(164, 36, 'measured') + text(20, 88, 'model above') + text(172, 88, 'model updated'),
  pause: '<path class="stop" d="M50 16h24l18 18v24l-18 18h-24l-18 -18v-24z"/><path class="white" d="M55 34v24M69 34v24"/>' + text(116, 42, 'laser stopped,') + text(116, 60, 'no correction sent'),
  service: level(20, 60, 'warn', 'before') + level(56, 150, 'lit', 'after'),
} as const

export function picture(id: Picture): HTMLElement {
  const el = document.createElement('div')
  el.className = 'picture'
  el.innerHTML = `<svg viewBox="0 0 264 92" aria-hidden="true">${DRAWINGS[id]}</svg>` // the constants above only
  return el
}
