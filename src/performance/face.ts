import { Euler, Matrix4, MathUtils } from 'three'
import type { FaceLandmarkerResult } from '@mediapipe/tasks-vision'
import type { BlendshapeMap, HeadTransform } from '../types'
import { REST_SEAL } from '../speech/visemes'

export type Pose = { shapes: BlendshapeMap; head: HeadTransform }
type Lids = { Left: number; Right: number }
export type Observation = { scores: BlendshapeMap; matrix?: number[]; opening?: number; lids?: Lids }
export const rest = (): Pose => ({
  shapes: { speechSeal: REST_SEAL },
  head: { pitch: 0, yaw: 0, roll: 0, gazeX: 0, gazeY: 0 },
})

const { clamp, smoothstep, lerp } = MathUtils
const unit = (n: number) => Number.isFinite(n) ? clamp(n, 0, 1) : 0
const sides = ['Left', 'Right'] as const

/** Keep the raw camera frame and landmark cloud out of the performance data. */
export function observe(result: FaceLandmarkerResult, aspect: number): Observation | null {
  const categories = result.faceBlendshapes?.[0]?.categories
  if (!categories?.length) return null
  const scores: BlendshapeMap = {}
  for (const { categoryName, score } of categories) scores[categoryName] = unit(score)
  const points = result.faceLandmarks?.[0]
  let opening: number | undefined
  let lids: Lids | undefined
  if (points?.length > 263) {
    // Inner lip gap relative to the eye span, independent of camera distance.
    const distance = (a: number, b: number) => Math.hypot(
      (points[a].x - points[b].x) * aspect, points[a].y - points[b].y,
      (points[a].z - points[b].z) * aspect)
    const span = distance(33, 263)
    if (span > 0.04) opening = unit(distance(13, 14) / span)
    if (points.length > 386 && span > 0.04) {
      // Width-normalized lid gaps disambiguate a smiling cheek from an actual blink.
      lids = {
        Left: unit(distance(386, 374) / Math.max(0.01, distance(362, 263))),
        Right: unit(distance(159, 145) / Math.max(0.01, distance(33, 133))),
      }
    }
  }
  return { scores, opening, lids, matrix: result.facialTransformationMatrixes?.[0]?.data }
}

const matrix = new Matrix4()
const rotation = new Euler()
function measure({ scores: s, matrix: transform }: Observation) {
  // Detector left is anatomical left. The studio is a mirror.
  const left = 1 - smoothstep(s.eyeBlinkLeft ?? 0, 0.24, 0.65)
  const right = 1 - smoothstep(s.eyeBlinkRight ?? 0, 0.24, 0.65)
  const weight = Math.max(0.01, left + right)
  let pitch = 0, yaw = 0, roll = 0
  if (transform?.length === 16 && transform.every(Number.isFinite)) {
    rotation.setFromRotationMatrix(matrix.fromArray(transform).extractRotation(matrix), 'YXZ')
    pitch = rotation.x
    yaw = -rotation.y
    roll = -rotation.z
  }
  return {
    pitch, yaw, roll,
    gazeX: (((s.eyeLookInLeft ?? 0) - (s.eyeLookOutLeft ?? 0)) * left +
      ((s.eyeLookOutRight ?? 0) - (s.eyeLookInRight ?? 0)) * right) / weight,
    gazeY: (((s.eyeLookUpLeft ?? 0) - (s.eyeLookDownLeft ?? 0)) * left +
      ((s.eyeLookUpRight ?? 0) - (s.eyeLookDownRight ?? 0)) * right) / weight,
  }
}

type Reading = Omit<Observation, 'matrix'> & { time: number; head: HeadTransform }
function median(values: number[]) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0
}

/** One time-based filter per channel. A fast gesture gets a shorter time constant
 * than small variations at rest. All meshes consume the same solved sample. */
function follow(from: number, to: number, dt: number, slow: number, fast: number) {
  const tau = lerp(slow, fast, smoothstep(Math.abs(to - from), 0.018, 0.22))
  return lerp(from, to, 1 - Math.exp(-dt / tau))
}

export class FacePerformance {
  private history: Reading[] = []
  private neutral = rest()
  private lipGap = 0.008
  private lids = { Left: 0.29, Right: 0.29 }
  private previous = rest()
  private lastTime = -Infinity

  center() {
    const samples = this.history
    if (!samples.length) return
    const neutral = rest()
    for (const key of Object.keys(neutral.head) as (keyof HeadTransform)[]) {
      neutral.head[key] = median(samples.map(s => s.head[key]))
    }
    for (const key of Object.keys(samples[0].scores)) {
      // Don't let a stray smile or a blink erase the whole expressive range.
      const cap = key === 'jawOpen' ? 0.1 : /^(browDown|eyeSquint)/.test(key) ? 0.58 : 0.28
      neutral.shapes[key] = Math.min(cap,
        median(samples.map(s => s.scores[key] ?? 0)))
    }
    for (const side of sides) {
      this.lids[side] = clamp(median(samples.map(s => s.lids?.[side] ?? 0.29)), 0.17, 0.4)
    }
    this.lipGap = Math.min(0.026, median(samples.map(s => s.opening ?? 0.008)))
    this.neutral = neutral
    this.previous = rest()
  }

  solve(observation: Observation, time: number, strength: number): Pose {
    const { scores, opening, lids } = observation
    const head = measure(observation)
    const dt = clamp(time - this.lastTime, 1, 100)
    this.lastTime = time
    this.history = this.history.filter(s => time - s.time < 420)
    this.history.push({ time, head, scores, opening, lids })

    const signal = (key: string, floor = 0.025) => {
      const baseline = Math.max(this.neutral.shapes[key] ?? 0, floor) + 0.006
      return unit(((scores[key] ?? 0) - baseline) / (1 - baseline))
    }
    const pose = rest()
    const shapes = pose.shapes
    for (const key of Object.keys(head) as (keyof HeadTransform)[]) {
      const eye = key === 'gazeX' || key === 'gazeY'
      const limit = eye ? 1 : key === 'pitch' ? 0.55 : key === 'yaw' ? 0.76 : 0.5
      const target = clamp((head[key] - this.neutral.head[key]) * (eye ? 1.75 : 0.96), -limit, limit)
      const closed = eye && Math.min(scores.eyeBlinkLeft ?? 0, scores.eyeBlinkRight ?? 0) > 0.42
      const old = this.previous.head[key]
      pose.head[key] = closed ? old : follow(old, target, dt, eye ? 65 : 55, eye ? 14 : 22)
    }

    // The distance between the lips distinguishes a moving jaw with closed
    // lips (M, B, P) from an open vowel. JawOpen alone misses that distinction.
    const gap = opening === undefined ? undefined : Math.max(0, opening - this.lipGap)
    const press = Math.max(signal('mouthClose'), (signal('mouthPressLeft') + signal('mouthPressRight')) / 2)
    const jaw = signal('jawOpen', 0.012)
    const open = gap === undefined ? jaw * 1.16 : 0.63 * jaw * 1.16 + 0.37 * unit(gap * 2.95)
    const contact = gap === undefined ? press : 1 - smoothstep(gap, 0.001, 0.036)
    const rounding = Math.max(signal('mouthFunnel'), signal('mouthPucker', 0.055))
    shapes.jawOpen = unit(open * strength * (1 - 0.84 * contact))
    shapes.mouthPucker = unit(signal('mouthPucker', 0.055) * 1.14 * strength)
    shapes.mouthFunnel = unit(signal('mouthFunnel') * 1.18 * strength) * (1 - 0.42 * shapes.mouthPucker)
    shapes.speechSeal = contact * lerp(REST_SEAL, 1, press)
    shapes.speechBite = unit(signal('mouthRollLower', 0.08) * 1.45) * (1 - contact) * (1 - smoothstep(open, 0.2, 0.46))
    shapes.browInnerUp = unit(signal('browInnerUp', 0.05) * 1.32 * strength)
    shapes.cheekPuff = unit(signal('cheekPuff', 0.03) * 1.45 * strength) * (1 - smoothstep(open, 0.16, 0.46))

    for (const side of sides) {
      const input = side === 'Right' ? 'Left' : 'Right'
      const read = (channel: string, floor?: number) => signal(channel + input, floor)
      const lid = lids ? lids[input] / this.lids[input] : 1
      const scoredBlink = smoothstep(read('eyeBlink', 0.09), 0.03, 0.68)
      const closure = 1 - smoothstep(lid, 0.22, 0.72)
      const blink = lids
        ? Math.max(closure * smoothstep(scores['eyeBlink' + input] ?? 0, 0.08, 0.5),
          scoredBlink * (1 - smoothstep(lid, 0.46, 0.88)))
        : scoredBlink
      const smile = unit((read('mouthSmile') + 0.18 * read('mouthDimple')) * 1.18 * strength) * (1 - rounding * 0.55)
      // This sculpt has a strong brow ridge. A smile already raises the lower lid
      // through the cheek morph, so leave room for the iris highlight.
      const squint = unit(read('eyeSquint', 0.21) * strength) * (1 - 0.57 * smile)
      const down = unit(read('browDown', 0.28) * 1.18 * strength) * (1 - 0.78 * smile)
      shapes['eyeBlink' + side] = blink
      shapes['eyeSquint' + side] = squint * (1 - blink)
      shapes['eyeWide' + side] = unit(read('eyeWide') * 1.45 * strength) * (1 - blink) * (1 - squint)
      shapes['browDown' + side] = down * (1 - 0.56 * blink)
      shapes['browOuterUp' + side] = unit(read('browOuterUp') * 1.32 * strength) * (1 - down)
      shapes['mouthSmile' + side] = smile
      shapes['mouthFrown' + side] = unit(read('mouthFrown') * 1.3 * strength) * (1 - smile)
      shapes['cheekSquint' + side] = Math.max(unit(read('cheekSquint') * strength), smile * (0.33 + 0.42 * squint))
      shapes['noseSneer' + side] = unit((read('noseSneer') + 0.18 * read('mouthUpperUp')) * strength)
      shapes['mouthStretch' + side] = unit(read('mouthStretch') * strength) * (1 - 0.7 * Math.max(smile, rounding))
      shapes['jaw' + side] = read('jaw', 0.04)
      shapes['mouth' + side] = read('mouth', 0.04)
    }
    for (const key of Object.keys(shapes)) {
      const blink = key.startsWith('eyeBlink')
      const lip = key.startsWith('mouth') || key.startsWith('jaw') || key.startsWith('speech')
      shapes[key] = follow(this.previous.shapes[key] ?? 0, shapes[key], dt,
        blink ? 20 : lip ? 34 : 58, blink ? 7 : lip ? 12 : 21)
    }
    this.previous = pose
    return pose
  }

  release(time: number) {
    const dt = clamp(time - this.lastTime, 0, 100)
    this.lastTime = time
    const pose = rest()
    const amount = 1 - Math.exp(-dt / 115)
    for (const [key, value] of Object.entries(this.previous.shapes)) {
      pose.shapes[key] = lerp(value, pose.shapes[key] ?? 0, amount)
    }
    for (const key of Object.keys(pose.head) as (keyof HeadTransform)[]) {
      pose.head[key] = lerp(this.previous.head[key], 0, amount)
    }
    this.previous = pose
    return pose
  }
}
