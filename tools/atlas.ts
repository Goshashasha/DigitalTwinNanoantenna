// Writes src/physics/atlas.json: enhancement of the 2D solver over geometry and wavelength (gold, index 1.27).
// Run with Node 22.18 or later: node tools/atlas.ts
import { writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { isMainThread, parentPort, Worker } from 'node:worker_threads'
import { runFdtd, transfer } from '../src/physics/fdtd.ts'

const axis = {
  gaps: [5, 6, 8, 10, 12, 15, 20, 30, 45, 65, 100],
  lengths: [80, 100, 120, 140, 160, 180, 220, 260, 320, 400],
  radii: [1, 4, 8, 16, 37],
  lambdas: Array.from({ length: 23 }, (_, i) => 700 + 50 * i),
}
const jobs = axis.gaps.flatMap((gap) => axis.lengths.flatMap((length) => axis.radii.map((radius) => ({ gap, length, radius }))))

if (isMainThread) {
  const values: number[][] = Array(jobs.length)
  let next = 0, done = 0
  const start = performance.now()
  for (let w = 0; w < Math.max(1, Math.floor(cpus().length / 2)); w++) {
    const worker = new Worker(new URL(import.meta.url))
    const feed = () => { if (next < jobs.length) worker.postMessage(next++); else void worker.terminate() }
    worker.on('error', (e) => { throw e })
    worker.on('message', ({ n, row }: { n: number; row: number[] }) => {
      values[n] = row
      if (++done % 50 === 0) console.log(`${done}/${jobs.length} in ${((performance.now() - start) / 1000).toFixed(0)} s`)
      if (done === jobs.length)
        writeFileSync(new URL('../src/physics/atlas.json', import.meta.url), JSON.stringify({ ...axis, values: values.flat() }) + '\n')
      feed()
    })
    feed()
  }
} else {
  parentPort!.on('message', (n: number) => {
    const { gap, length, radius } = jobs[n]!
    // the same mesh rule and probe as src/physics/simulated.ts, checked by tests/atlas.test.ts
    const dx = Math.max(2.5, Math.min(5, gap / 2))
    const run = runFdtd({ dx, gap, length, radius, material: 'Au', index: 1.27, lambda: 1050, duration: 3, quad: 0, metal: true, frames: false })
    parentPort!.postMessage({ n, row: axis.lambdas.map((l) => Number(transfer(run, l).enhancement.toPrecision(3))) })
  })
}
