import { FaceLandmarker } from '@mediapipe/tasks-vision'
import { observe } from './face'

export async function createLandmarker(wasmLoaderPath: string, wasmBinaryPath: string) {
  // Start the model download alongside WASM initialization. MediaPipe reads
  // the stream when its runtime is ready, without a second network round trip.
  const model = new ReadableStream<Uint8Array>({
    async start(controller) {
      const response = await fetch('/tracking/face-v1.task')
      if (!response.ok) throw new Error('Could not load the tracking model')
      controller.enqueue(new Uint8Array(await response.arrayBuffer()))
      controller.close()
    },
  })
  const detector = await FaceLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
    baseOptions: { modelAssetBuffer: model.getReader(), delegate: 'CPU' },
    runningMode: 'VIDEO', numFaces: 1,
    outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
  })
  return {
    detect(input: ImageBitmap | HTMLVideoElement, time: number) {
      const aspect = 'videoWidth' in input ? input.videoWidth / input.videoHeight : input.width / input.height
      return observe(detector.detectForVideo(input, time), aspect)
    },
    close: () => detector.close(),
  }
}
