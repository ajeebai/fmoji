import { useCallback, useEffect, useRef, useState } from 'react'
import type { FaceLandmarker } from '@mediapipe/tasks-vision'
import * as THREE from 'three'
import type { BlendshapeMap, HeadTransform } from '../types'

type TrackingStatus = 'idle' | 'starting' | 'waiting' | 'tracking' | 'error'
type Orientation = Pick<HeadTransform, 'pitch' | 'yaw' | 'roll'>

const CENTER: Orientation = { pitch: 0, yaw: 0, roll: 0 }
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm'
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

function cameraError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return 'Camera permission denied. Allow camera access in your browser and try again.'
    }
    if (error.name === 'NotFoundError') return 'No camera found. Connect a camera and try again.'
    if (error.name === 'NotReadableError') return 'The camera is unavailable. Close other apps using it and try again.'
  }
  return 'Face tracking could not start. Check your connection and try again.'
}

async function createLandmarker() {
  const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
  const fileset = await FilesetResolver.forVisionTasks(WASM_URL)
  const create = (delegate: 'GPU' | 'CPU') => FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  })
  try {
    return await create('GPU')
  } catch {
    return create('CPU')
  }
}

export function useFaceTracker() {
  const [status, setStatus] = useState<TrackingStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const landmarkerRef = useRef<FaceLandmarker | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const generation = useRef(0)
  const running = useRef(false)
  const measuredHead = useRef<Orientation>(CENTER)
  const center = useRef<Orientation>(CENTER)
  const liveShapesRef = useRef<BlendshapeMap>({})
  const liveHeadRef = useRef<HeadTransform>({ ...CENTER, gazeX: 0, gazeY: 0 })

  const stop = useCallback(() => {
    generation.current++
    running.current = false
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    liveShapesRef.current = {}
    liveHeadRef.current = { ...CENTER, gazeX: 0, gazeY: 0 }
    measuredHead.current = CENTER
    center.current = CENTER
    setStatus('idle')
    setError(null)
  }, [])

  const recenter = useCallback(() => {
    center.current = measuredHead.current
    Object.assign(liveHeadRef.current, CENTER)
  }, [])

  const start = useCallback(async () => {
    if (running.current) return
    running.current = true
    const ticket = ++generation.current
    const fail = (message: string) => {
      if (ticket !== generation.current) return
      stop()
      setError(message)
      setStatus('error')
    }
    setError(null)
    setStatus('starting')
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        fail('Camera access is unavailable here. Open the studio on a secure page and try again.')
        return
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      })
      if (ticket !== generation.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      streamRef.current = stream
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => fail('The camera disconnected. Reconnect it and try again.'), { once: true })
      }
      const video = videoRef.current
      if (!video) {
        fail('The camera preview could not open. Try again.')
        return
      }
      video.srcObject = stream
      await video.play()
      if (ticket !== generation.current) return
      let landmarker = landmarkerRef.current
      if (!landmarker) {
        landmarker = await createLandmarker()
        if (ticket !== generation.current) {
          landmarker.close()
          return
        }
        landmarkerRef.current = landmarker
      }
      setStatus('waiting')
      const detector = landmarker
      const matrix = new THREE.Matrix4()
      const euler = new THREE.Euler(0, 0, 0, 'YXZ')
      let lastVideoTime = -1
      let lastFaceTime = -Infinity
      let tracking = false

      const detect = (time: number) => {
        if (ticket !== generation.current) return
        try {
          if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
            lastVideoTime = video.currentTime
            const result = detector.detectForVideo(video, time)
            const categories = result.faceBlendshapes?.[0]?.categories
            if (categories?.length) {
              lastFaceTime = time
              if (!tracking) {
                tracking = true
                setStatus('tracking')
              }
              const scores: BlendshapeMap = {}
              const next: BlendshapeMap = {}
              for (const { categoryName: name, score } of categories) {
                const val = THREE.MathUtils.clamp(score, 0, 1)
                scores[name] = val
                const boost = name.startsWith('mouthSmile') || name.startsWith('brow') ? 1.15
                  : name === 'jawOpen' ? 1.1 : 1
                next[name] = THREE.MathUtils.lerp(liveShapesRef.current[name] ?? 0, Math.min(1, val * boost), 0.55)
              }
              liveShapesRef.current = next
              const gazeX = ((scores.eyeLookInLeft ?? 0) - (scores.eyeLookOutLeft ?? 0)) * 1.4
              const gazeY = ((scores.eyeLookUpLeft ?? 0) - (scores.eyeLookDownLeft ?? 0)) * 1.4
              const head = liveHeadRef.current
              head.gazeX = THREE.MathUtils.lerp(head.gazeX, THREE.MathUtils.clamp(gazeX, -1, 1), 0.45)
              head.gazeY = THREE.MathUtils.lerp(head.gazeY, THREE.MathUtils.clamp(gazeY, -1, 1), 0.45)

              const transform = result.facialTransformationMatrixes?.[0]?.data
              if (transform) {
                euler.setFromRotationMatrix(matrix.fromArray(transform), 'YXZ')
                const pose = { pitch: euler.x * 0.9, yaw: -euler.y * 0.95, roll: -euler.z * 0.85 }
                measuredHead.current = pose
                head.pitch = THREE.MathUtils.lerp(head.pitch, THREE.MathUtils.clamp(pose.pitch - center.current.pitch, -0.55, 0.55), 0.35)
                head.yaw = THREE.MathUtils.lerp(head.yaw, THREE.MathUtils.clamp(pose.yaw - center.current.yaw, -0.75, 0.75), 0.35)
                head.roll = THREE.MathUtils.lerp(head.roll, THREE.MathUtils.clamp(pose.roll - center.current.roll, -0.45, 0.45), 0.35)
              }
            }
          }

          if (tracking && time - lastFaceTime > 400) {
            tracking = false
            liveShapesRef.current = {}
            liveHeadRef.current = { ...CENTER, gazeX: 0, gazeY: 0 }
            setStatus('waiting')
          }
          rafRef.current = requestAnimationFrame(detect)
        } catch {
          detector.close()
          landmarkerRef.current = null
          fail('Face tracking paused unexpectedly. Try reconnecting the camera.')
        }
      }
      rafRef.current = requestAnimationFrame(detect)
    } catch (err) {
      fail(cameraError(err))
    }
  }, [stop])

  useEffect(() => () => {
    stop()
    landmarkerRef.current?.close()
    landmarkerRef.current = null
  }, [stop])

  return {
    status,
    isActive: status === 'tracking' || status === 'waiting',
    isLoading: status === 'starting',
    error,
    videoRef,
    start,
    stop,
    recenter,
    liveShapesRef,
    liveHeadRef,
  }
}
