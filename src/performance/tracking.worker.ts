import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import binary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'
import { createLandmarker } from './landmarker'

createLandmarker(loader, binary).then(detector => {
  self.onmessage = ({ data }: MessageEvent<{ frame: ImageBitmap; time: number }>) => {
    try {
      self.postMessage({ face: detector.detect(data.frame, data.time) })
    } catch {
      self.postMessage({ failed: true })
    } finally {
      data.frame.close()
    }
  }
  self.postMessage({ ready: true })
}).catch(() => self.postMessage({ failed: true }))
