// The runner of the browser: one worker per run, terminated when it ends or is cancelled.
import type { RunOutput } from '../physics/fdtd'
import type { Runner } from './jobs'
import type { WorkerReply } from './worker'
import SimWorker from './worker?worker&inline'

export const workerRunner: Runner = {
  start(input, onProgress) {
    let worker: Worker | undefined
    // a worker that cannot be created rejects the promise, like one that dies later
    const done = new Promise<RunOutput>((resolve, reject) => {
      worker = new SimWorker()
      const end = () => worker!.terminate()
      worker.onmessage = (e: MessageEvent<WorkerReply>) => {
        const reply = e.data
        if ('progress' in reply) return onProgress(reply.progress)
        end()
        if ('error' in reply) reject(new Error(reply.error))
        else resolve(reply.output)
      }
      worker.onerror = (e) => { end(); reject(new Error(e.message || 'the worker stopped')) }
      worker.onmessageerror = () => { end(); reject(new Error('the result could not be read')) }
      worker.postMessage({ id: 0, input })
    })
    return { done, cancel: () => worker?.terminate() }
  },
}
