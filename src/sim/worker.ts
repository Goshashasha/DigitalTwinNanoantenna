// One FDTD run per message, off the main thread.
import { runFdtd, type RunInput, type RunOutput } from '../physics/fdtd'

export type WorkerReply = { id: number } & ({ progress: number } | { output: RunOutput } | { error: string })

const reply = (message: WorkerReply, transfer: Transferable[] = []) => self.postMessage(message, { transfer })

self.onmessage = (e: MessageEvent<{ id: number; input: RunInput }>) => {
  const { id, input } = e.data
  try {
    const output = runFdtd(input, (progress) => reply({ id, progress }))
    const { gapWave, incWave, frames, incRows, enhancementMap } = output
    const arrays = [gapWave, incWave, ...frames, ...incRows, ...(enhancementMap ? [enhancementMap] : [])]
    reply({ id, output }, arrays.map((a) => a.buffer))
  } catch (error) {
    reply({ id, error: error instanceof Error ? error.message : String(error) })
  }
}
