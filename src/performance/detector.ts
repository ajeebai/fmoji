import type { Observation } from './face'
import fallbackLoader from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import fallbackBinary from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'

type Detector = {
  detect: (video: HTMLVideoElement, time: number) => Promise<Observation | null>
  close: () => void
}

function startWorker(signal: AbortSignal): Promise<Detector> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./tracking.worker.ts', import.meta.url), { type: 'module' })
    let closed = false
    let pending: ((value: Observation | null) => void) | undefined
    let fail: (() => void) | undefined
    const close = () => {
      if (closed) return
      closed = true
      signal.removeEventListener('abort', close)
      worker.terminate()
      reject(new Error('Camera worker unavailable'))
      fail?.()
    }
    signal.addEventListener('abort', close, { once: true })
    worker.onerror = close
    worker.onmessage = ({ data }) => {
      if (data.failed) return close()
      if (data.ready) {
        resolve({
          close,
          async detect(video, time) {
            const frame = await createImageBitmap(video)
            if (closed) {
              frame.close()
              throw new Error('Camera closed')
            }
            return new Promise((done, error) => {
              pending = done
              fail = error
              worker.postMessage({ frame, time }, [frame])
            })
          },
        })
      } else {
        pending?.(data.face)
        pending = fail = undefined
      }
    }
  })
}

export async function createDetector(signal: AbortSignal): Promise<Detector> {
  if (typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function') {
    try {
      return await startWorker(signal)
    } catch {
      if (signal.aborted) throw new Error('Camera closed')
    }
  }
  // Some WebKit versions have canvas support but cannot initialize the detector in a worker.
  const { createLandmarker } = await import('./landmarker')
  const detector = await createLandmarker(fallbackLoader, fallbackBinary)
  return { close: detector.close, detect: async (video, time) => detector.detect(video, time) }
}
