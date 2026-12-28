import { useCallback, useEffect, useRef, useState } from 'react'
import { createDetector } from '../performance/detector'
import { FacePerformance, rest } from '../performance/face'

type TrackingStatus = 'idle' | 'starting' | 'waiting' | 'tracking' | 'error'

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

export function useFaceTracker() {
  const [status, setStatus] = useState<TrackingStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const detectorRef = useRef<Awaited<ReturnType<typeof createDetector>> | null>(null)
  const startup = useRef<AbortController | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const cancelFrames = useRef<(() => void) | null>(null)
  const generation = useRef(0)
  const running = useRef(false)
  const performanceRef = useRef(new FacePerformance())
  const strength = useRef(1)
  const liveShapesRef = useRef(rest().shapes)
  const liveHeadRef = useRef(rest().head)
  const apply = (pose: ReturnType<typeof rest>) => {
    liveShapesRef.current = pose.shapes
    liveHeadRef.current = pose.head
  }

  const stop = useCallback(() => {
    generation.current++
    running.current = false
    cancelFrames.current?.()
    cancelFrames.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    startup.current?.abort()
    startup.current = null
    detectorRef.current?.close()
    detectorRef.current = null
    performanceRef.current = new FacePerformance()
    apply(rest())
    setStatus('idle')
    setError(null)
  }, [])

  const recenter = useCallback(() => {
    performanceRef.current.center()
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
      // Start the local detector while the camera permission prompt and first
      // frame are pending. Each branch owns cleanup if the other one fails.
      startup.current = new AbortController()
      const openVideo = async () => {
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
        return video
      }
      const [video, detector] = await Promise.all([
        openVideo(),
        createDetector(startup.current.signal).then(detector => {
          if (ticket !== generation.current) detector.close()
          else detectorRef.current = detector
          return detector
        }),
      ])
      if (!video || ticket !== generation.current) return
      const solver = performanceRef.current
      setStatus('waiting')
      let lastVideoTime = -1
      let lastFaceTime = -Infinity
      let tracking = false
      let missing = false
      let pending = false
      const sample = (time: number) => {
        if (ticket !== generation.current || pending || video.readyState < 2) return
        pending = true
        lastVideoTime = video.currentTime
        detector.detect(video, time).then(face => {
          pending = false
          if (ticket !== generation.current) return
          missing = !face
          if (!face) return
          lastFaceTime = performance.now()
          apply(solver.solve(face, lastFaceTime, strength.current))
          if (!tracking) {
            tracking = true
            setStatus('tracking')
          }
        }).catch(() => fail('Face tracking paused unexpectedly. Try reconnecting the camera.'))
      }

      // The playback clock can tick at 120 Hz even on a 30 Hz webcam. Only
      // transfer a bitmap for a newly presented frame and never queue a backlog.
      let frameId: number | undefined
      let lastPresentation = -Infinity
      const onFrame = (time: number) => {
        if (ticket !== generation.current) return
        lastPresentation = time
        sample(time)
        frameId = video.requestVideoFrameCallback(onFrame)
      }
      if (typeof video.requestVideoFrameCallback === 'function') {
        frameId = video.requestVideoFrameCallback(onFrame)
        lastPresentation = performance.now()
      }

      let lastFallback = -Infinity
      const tick = (time: number) => {
        if (ticket !== generation.current) return
        // Some engines suspend frame callbacks when self view is hidden.
        if (time - lastPresentation > 150 && time - lastFallback >= 30 && video.currentTime !== lastVideoTime) {
          lastFallback = time
          sample(time)
        }
        // Only release on missed detections or a stalled stream. A slow render
        // on its own must not turn a held smile into a pulsing one.
        if (Number.isFinite(lastFaceTime) && time - lastFaceTime > (missing ? 180 : 1000)) {
          apply(solver.release(time))
          if (tracking && time - lastFaceTime > 400) {
            tracking = false
            setStatus('waiting')
          }
        }
        rafId = requestAnimationFrame(tick)
      }
      let rafId = requestAnimationFrame(tick)
      cancelFrames.current = () => {
        cancelAnimationFrame(rafId)
        if (frameId !== undefined) video.cancelVideoFrameCallback(frameId)
      }
    } catch (err) {
      fail(cameraError(err))
    }
  }, [stop])

  useEffect(() => {
    window.addEventListener('pagehide', stop)
    return () => {
      window.removeEventListener('pagehide', stop)
      stop()
    }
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
    strength,
    liveShapesRef,
    liveHeadRef,
  }
}
