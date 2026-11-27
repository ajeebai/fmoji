import { useCallback, useEffect, useRef, useState } from 'react'
import type { FaceLandmarker } from '@mediapipe/tasks-vision'
import * as THREE from 'three'
import { BlendshapeMap, HeadTransform } from '../types'

export interface FaceTrackerState {
  isActive: boolean
  isLoading: boolean
  error: string | null
  videoRef: React.RefObject<HTMLVideoElement>
  start: () => Promise<void>
  stop: () => void
  liveShapesRef: React.MutableRefObject<BlendshapeMap>
  liveHeadRef: React.MutableRefObject<HeadTransform>
}

const WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm'
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

export function useFaceTracker(): FaceTrackerState {
  const [isActive, setIsActive] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const videoRef = useRef<HTMLVideoElement>(null)
  const landmarkerRef = useRef<FaceLandmarker | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const lastVideoTimeRef = useRef<number>(-1)

  const liveShapesRef = useRef<BlendshapeMap>({})
  const liveHeadRef = useRef<HeadTransform>({
    pitch: 0,
    yaw: 0,
    roll: 0,
    gazeX: 0,
    gazeY: 0,
  })

  const stop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setIsActive(false)
    setIsLoading(false)
  }, [])

  const start = useCallback(async () => {
    setError(null)
    setIsLoading(true)
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is not supported in this browser.')
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: false,
      })
      streamRef.current = stream

      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }

      // Lazy-load @mediapipe/tasks-vision only on first Live Camera click -> fast initial load!
      if (!landmarkerRef.current) {
        const { FaceLandmarker: FL, FilesetResolver } = await import('@mediapipe/tasks-vision')
        const fileset = await FilesetResolver.forVisionTasks(WASM_URL)
        landmarkerRef.current = await FL.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
        })
      }

      setIsActive(true)
      setIsLoading(false)

      const mat4 = new THREE.Matrix4()
      const euler = new THREE.Euler(0, 0, 0, 'YXZ')

      const detectLoop = () => {
        const video = videoRef.current
        const landmarker = landmarkerRef.current
        if (!video || !landmarker || !streamRef.current) return

        if (video.readyState >= 2 && video.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = video.currentTime
          const result = landmarker.detectForVideo(video, performance.now())

          if (result.faceBlendshapes?.[0]?.categories) {
            const next: BlendshapeMap = {}
            let lookOutL = 0
            let lookInL = 0
            let lookUpL = 0
            let lookDownL = 0

            for (const cat of result.faceBlendshapes[0].categories) {
              const name = cat.categoryName
              const val = Math.min(1, Math.max(0, cat.score))
              if (name === 'eyeLookOutLeft') lookOutL = val
              else if (name === 'eyeLookInLeft') lookInL = val
              else if (name === 'eyeLookUpLeft') lookUpL = val
              else if (name === 'eyeLookDownLeft') lookDownL = val

              const prev = liveShapesRef.current[name] ?? 0
              const boost =
                name.startsWith('mouthSmile') || name.startsWith('brow')
                  ? 1.15
                  : name === 'jawOpen'
                    ? 1.1
                    : 1.0
              next[name] = prev * 0.45 + Math.min(1, val * boost) * 0.55
            }
            liveShapesRef.current = next

            const targetGazeX = THREE.MathUtils.clamp((lookInL - lookOutL) * 1.4, -1, 1)
            const targetGazeY = THREE.MathUtils.clamp((lookUpL - lookDownL) * 1.4, -1, 1)
            liveHeadRef.current.gazeX = THREE.MathUtils.lerp(
              liveHeadRef.current.gazeX,
              targetGazeX,
              0.45
            )
            liveHeadRef.current.gazeY = THREE.MathUtils.lerp(
              liveHeadRef.current.gazeY,
              targetGazeY,
              0.45
            )
          }

          if (result.facialTransformationMatrixes?.[0]?.data) {
            mat4.fromArray(result.facialTransformationMatrixes[0].data)
            euler.setFromRotationMatrix(mat4, 'YXZ')
            const targetPitch = THREE.MathUtils.clamp(euler.x * 0.9, -0.55, 0.55)
            const targetYaw = THREE.MathUtils.clamp(-euler.y * 0.95, -0.75, 0.75)
            const targetRoll = THREE.MathUtils.clamp(-euler.z * 0.85, -0.45, 0.45)

            liveHeadRef.current.pitch = THREE.MathUtils.lerp(
              liveHeadRef.current.pitch,
              targetPitch,
              0.35
            )
            liveHeadRef.current.yaw = THREE.MathUtils.lerp(
              liveHeadRef.current.yaw,
              targetYaw,
              0.35
            )
            liveHeadRef.current.roll = THREE.MathUtils.lerp(
              liveHeadRef.current.roll,
              targetRoll,
              0.35
            )
          }
        }

        rafRef.current = requestAnimationFrame(detectLoop)
      }

      rafRef.current = requestAnimationFrame(detectLoop)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start face tracking.'
      setError(msg)
      stop()
    }
  }, [stop])

  useEffect(() => {
    return () => {
      stop()
      landmarkerRef.current?.close()
      landmarkerRef.current = null
    }
  }, [stop])

  return {
    isActive,
    isLoading,
    error,
    videoRef,
    start,
    stop,
    liveShapesRef,
    liveHeadRef,
  }
}
