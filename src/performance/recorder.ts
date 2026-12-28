import { addAfterEffect } from '@react-three/fiber'
import { studioBackdrop } from '../utils/color'
import type { Pose } from './face'

const SIZE = 1080
export const TIME_LIMIT = 60
type Frame = Pose & { at: number }
export type Take = { video: Blob; frames: Frame[]; duration: number; voice: boolean; strip: string; poster: string }

// Sample only the composited avatar. Decimate older samples as a take grows,
// keeping at most 32 small canvases without blocking recording on image encoding.
function filmstrip() {
  const size = 88
  const count = 10
  let interval = 0.064
  let samples: { at: number; canvas: HTMLCanvasElement }[] = []
  return {
    sample(at: number, output: HTMLCanvasElement) {
      if (samples.length && at < samples[samples.length - 1].at + interval) return
      if (samples.length === 32) {
        samples = samples.filter((_, index) => index % 2 === 0)
        interval *= 2
      }
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      canvas.getContext('2d')?.drawImage(output, 0, 0, size, size)
      samples.push({ at, canvas })
    },
    finish(duration: number) {
      const strip = document.createElement('canvas')
      strip.width = size * count
      strip.height = size
      const ctx = strip.getContext('2d')
      for (let i = 0; i < count; i++) {
        const at = (i + 0.5) * duration / count
        const closest = samples.reduce((a, b) => Math.abs(a.at - at) < Math.abs(b.at - at) ? a : b)
        ctx?.drawImage(closest.canvas, i * size, 0)
      }
      return strip.toDataURL()
    },
  }
}

export function poseAt(frames: Frame[], time: number) {
  let left = 0
  let right = frames.length
  while (left + 1 < right) {
    const mid = (left + right) >> 1
    if (frames[mid].at <= time) left = mid
    else right = mid
  }
  return frames[left]
}

function audioLevel(stream: MediaStream) {
  const context = new AudioContext()
  const analyser = context.createAnalyser()
  analyser.fftSize = 512
  context.createMediaStreamSource(stream).connect(analyser)
  const data = new Uint8Array(analyser.fftSize)
  return {
    read() {
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (const n of data) sum += ((n - 128) / 128) ** 2
      return Math.min(1, Math.sqrt(sum / data.length) * 5)
    },
    close() { void context.close() },
  }
}

export function canRecord() {
  return typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream
}

/** Only the avatar canvas and the optional microphone track reach MediaRecorder.
 * The camera stream is owned entirely by the tracker. */
export function recordTake(source: HTMLCanvasElement, color: string, mic: MediaStream | null,
  readPose: () => Pose, update: (elapsed: number, level: number) => void) {
  const output = document.createElement('canvas')
  output.width = output.height = SIZE
  const ctx = output.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('Could not open the recording canvas.')
  const { x, y, stops } = studioBackdrop(color)
  const gradient = ctx.createRadialGradient(x * SIZE, y * SIZE, 0, x * SIZE, y * SIZE,
    SIZE * Math.hypot(Math.max(x, 1 - x), Math.max(y, 1 - y)))
  for (const [offset, value] of stops) gradient.addColorStop(offset, value)
  ctx.fillStyle = gradient

  const paint = () => {
    ctx.fillRect(0, 0, SIZE, SIZE)
    ctx.drawImage(source, 0, 0, SIZE, SIZE)
  }
  // captureStream can immediately sample its canvas when the video track
  // is attached. Prime it before MediaRecorder can encode a black first frame.
  paint()
  const poster = output.toDataURL('image/jpeg', 0.92)
  const frames: Frame[] = []
  const strip = filmstrip()
  const chunks: Blob[] = []
  const stream = output.captureStream(30)
  const voice = mic?.getAudioTracks()[0]
  if (voice) stream.addTrack(voice)
  const formats = voice
    ? ['video/mp4;codecs=avc1.42E028,mp4a.40.2', 'video/webm;codecs=vp8,opus']
    : ['video/mp4;codecs=avc1.42E028', 'video/webm;codecs=vp8']
  const mimeType = [...formats, 'video/webm', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type))
  let recorder: MediaRecorder
  let meter: ReturnType<typeof audioLevel> | undefined
  try {
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 7_000_000 })
    if (mic && typeof AudioContext !== 'undefined') meter = audioLevel(mic)
  } catch (error) {
    stream.getTracks().forEach(track => track.stop())
    throw error
  }
  let start = 0
  let duration = 0
  let stopped = false
  let unsubscribe: (() => void) | undefined
  let timeout = 0
  let rejectTake: (reason: Error) => void
  const stop = () => {
    if (stopped) return
    stopped = true
    duration = (performance.now() - start) / 1000
    clearTimeout(timeout)
    unsubscribe?.()
    source.removeEventListener('webglcontextlost', stop)
    voice?.removeEventListener('ended', stop)
    if (recorder.state !== 'inactive') recorder.stop()
    stream.getTracks().forEach(track => track.stop())
    meter?.close()
  }
  const done = new Promise<Take>((resolve, reject) => {
    rejectTake = reject
    recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data) }
    recorder.onerror = () => {
      reject(new Error('The browser stopped recording. Try a shorter take.'))
      stop()
    }
    recorder.onstop = async () => {
      stop()
      if (!chunks.length || !frames.length) {
        reject(new Error('Empty recording. Try another take.'))
        return
      }
      let video = new Blob(chunks, { type: recorder.mimeType || chunks[0].type })
      if (video.type.startsWith('video/webm')) {
        try {
          const { default: fixDuration } = await import('fix-webm-duration')
          video = await fixDuration(video, duration * 1000, { logger: false })
        } catch {
          // Keep the original playable file even if duration metadata is unavailable.
        }
      }
      resolve({ video, frames, duration, voice: !!voice, poster, strip: strip.finish(duration) })
    }
  })
  const draw = () => {
    const at = (performance.now() - start) / 1000
    if (stopped || (frames.length && at - frames[frames.length - 1].at < 0.029)) return
    try {
      paint()
      strip.sample(at, output)
      const { head, shapes } = readPose()
      frames.push({ at, head: { ...head }, shapes: { ...shapes } })
      update(at, meter?.read() ?? 0)
    } catch {
      rejectTake(new Error('The frame could not be captured. Try again.'))
      stop()
    }
  }
  try {
    start = performance.now()
    recorder.start(1000)
    unsubscribe = addAfterEffect(draw)
    timeout = window.setTimeout(stop, TIME_LIMIT * 1000)
    voice?.addEventListener('ended', stop, { once: true })
    source.addEventListener('webglcontextlost', stop, { once: true })
    draw()
  } catch (error) {
    stop()
    throw error
  }
  return { stop, done }
}
