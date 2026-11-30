// Built into one file by e2e/worker.spec.ts: one round trip with the inline simulation worker.
import SimWorker from '../../src/sim/worker?worker&inline'

const done = (data: Record<string, string>) => Object.assign(document.body.dataset, data, { state: 'done' })
try {
  const worker = new SimWorker()
  let progress = 0
  worker.onerror = (e) => done({ error: e.message || 'worker error' })
  worker.onmessage = (e) => {
    if ('progress' in e.data) { progress++; return }
    const { id, output, error } = e.data
    done(error ? { error } : { reply: `${id}`, progress: `${progress}`, samples: `${output.gapWave?.length ?? 0}`, steps: `${output.steps ?? 0}` })
  }
  worker.postMessage({
    id: 7,
    input: { dx: 5, gap: 10, length: 220, radius: 4, material: 'Au', index: 1.27, lambda: 1050, duration: 3, quad: 0, metal: true, frames: false },
  })
} catch (e) {
  done({ error: String(e) })
}
