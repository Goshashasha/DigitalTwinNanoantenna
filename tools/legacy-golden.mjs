// Regenerates tests/fixtures/legacy-golden.json from the prototype kept in git history.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const html = execFileSync('git', ['show', '5865132:index.html'], { encoding: 'utf8' })

function extract(name) {
  const start = html.indexOf(`function ${name}(`)
  if (start < 0) throw new Error(`function ${name} not found`)
  let depth = 0
  for (let i = html.indexOf('{', start); i < html.length; i++) {
    if (html[i] === '{') depth++
    else if (html[i] === '}' && --depth === 0) return html.slice(start, i + 1)
  }
  throw new Error(`unbalanced braces in ${name}`)
}

const source = `const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
${extract('physics').replace('design:design()', 'x:0')}
${extract('wave')}
return { physics, wave }`

const base = { gap: 10, length: 220, radius: 4, lambda: 1177, duration: 10, energy: 190, cep: 0, pol: 0, rep: 78, material: 'Au', wear: 0 }
const variations = [
  ...['Au', 'Ag', 'Cu', 'Al'].map((material) => ({ material })),
  ...Object.entries({ gap: [3, 60], length: [80, 400], radius: [1, 25], lambda: [700, 1800], duration: [3, 30], energy: [10, 400], cep: [-180, 90], pol: [45, 90], wear: [40, 100] })
    .flatMap(([key, values]) => values.map((v) => ({ [key]: v }))),
  { gap: 25, wear: 40, lambda: 1300, material: 'Cu', cep: 37 },
]

const cases = variations.map((v) => {
  const input = { ...base, ...v }
  const { physics, wave } = new Function('p', source)(input)
  const f = physics()
  return { input, out: { g: f.g, r: f.r, res: f.res, enh: f.enh, amp: f.amp, a: (f.amp * f.enh) / 25, wave0: wave(0), wave3: wave(3.3) } }
})

writeFileSync(new URL('../tests/fixtures/legacy-golden.json', import.meta.url), JSON.stringify(cases, null, 1) + '\n')
console.log(cases.length, 'cases; last:', cases.at(-1).out)
