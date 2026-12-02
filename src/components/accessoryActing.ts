import { MathUtils } from 'three'
import type { Vector3 } from 'three'
import type { BlendshapeMap } from '../types'

const ease = MathUtils.smoothstep

export const BUBBLE_DURATION = 4.5

export const createBubbleActing = () => ({
  weight: 0, fill: 0, focus: 0, lift: 0, blink: 0, grin: 0, recoil: 0,
  mouth: {} as BlendshapeMap,
})

export function sampleBubble(time: number, out: ReturnType<typeof createBubbleActing>) {
  const inhale = ease(time, 0.03, 0.42) * (1 - ease(time, 0.42, 0.72))
  const blow = ease(time, 0.42, 0.78) * (1 - ease(time, 2.88, 3.04))
  const pressure = ease(time, 0.40, 0.86) * (1 - 0.66 * ease(time, 0.94, 2.88))
  const grin = ease(time, 3.12, 3.53) * (1 - ease(time, 4.06, 4.48))
  out.weight = ease(time, 0.03, 0.48) * (1 - ease(time, 4.04, BUBBLE_DURATION))
  out.fill = ease(time, 0.66, 2.30) * (1 - ease(time, 2.89, 3.01))
  out.focus = ease(time, 0.48, 1.02) * (1 - ease(time, 2.92, 3.35))
  out.lift = Math.max(inhale * 0.31, blow * 0.17)
  out.blink = 0.72 * ease(time, 2.88, 2.98) * (1 - ease(time, 3.03, 3.20))
  out.grin = grin
  out.recoil = ease(time, 2.92, 3.04) * (1 - ease(time, 3.07, 3.37))
  out.mouth.jawOpen = 0.10 * inhale
  out.mouth.mouthPucker = 0.76 * blow
  out.mouth.mouthFunnel = 0.10 * blow
  out.mouth.cheekPuff = 0.92 * pressure * blow
  out.mouth.speechSeal = 0.85 * blow
  out.mouth.mouthSmileLeft = 0.50 * grin
  out.mouth.mouthSmileRight = 0.40 * grin
}

export type CigarActing = { visible: boolean; grip: number; draw: number; exhale: number }
export type ButterflyActing = { position: Vector3; attention: number }
