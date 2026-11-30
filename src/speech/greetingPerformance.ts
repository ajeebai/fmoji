import type { ConversationEyes } from './conversationEyes'
import { sampleConversationEyes } from './conversationEyes'
import settings from './greeting.json'
import { sampleSpeech, setMouthPose } from './visemes'
import type { MouthPose, SpeechSample } from './visemes'

export interface ConversationPresence {
  weight: number
  listening: number
  pitch: number
  yaw: number
  roll: number
}

function ease(value: number, start: number, end: number) {
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)))
  return t * t * (3 - 2 * t)
}

function pulse(time: number, start: number, peak: number, end: number) {
  return ease(time, start, peak) * (1 - ease(time, peak, end))
}

export function sampleGreetingPresence(time: number, spokenDuration: number, out: ConversationPresence) {
  const after = time - settings.lead - spokenDuration
  const headTurn = ease(time, 0.59, 1.14) * (1 - ease(after, 0.16, 0.91))
  const breath = pulse(time, 1.62, 1.94, settings.lead + 0.16)
  out.weight = ease(time, 0.31, 0.69) * (1 - ease(after, 0.30, 1.01))
  out.listening = ease(time, 0.57, 0.93) * (1 - ease(time, 1.72, settings.lead + 0.17))
  out.pitch = headTurn * 0.022 - breath * 0.051
  out.yaw = headTurn * 0.075
  out.roll = -headTurn * 0.028
  return out
}

export function sampleGreetingMouth(time: number, sample: SpeechSample, amount: number, out: MouthPose) {
  const speechTime = time - settings.lead
  if (speechTime >= 0 && speechTime < sample.duration) sampleSpeech(sample, speechTime, out, amount)
  else setMouthPose(out, 'rest')
  const breath = pulse(time, 1.64, 1.94, settings.lead + 0.16)
  out.jawOpen = Math.max(out.jawOpen, 0.073 * breath)
  out.speechSeal *= 1 - 0.86 * breath
  return out
}

export function sampleGreetingEyes(time: number, duration: number, out: ConversationEyes) {
  const speechTime = time - settings.lead
  if (speechTime >= 0 && speechTime < duration) {
    sampleConversationEyes(speechTime, duration, out)
    const release = 1 - ease(speechTime, 0, 0.30)
    out.x = out.x * (1 - release) + 0.095 * release
    out.y += 0.026 * release
    out.brow += 0.065 * pulse(speechTime, 0.03, 0.19, 0.46)
    return out
  }
  const listen = ease(time, 0.36, 0.58) * (1 - ease(time, 0.65, 1.05))
  const after = speechTime - duration
  out.x = time < settings.lead ? 0.095 * ease(time, 0.38, 0.86) + 0.26 * listen : 0.11 * pulse(after, 0, 0.22, 0.61)
  out.y = 0.045 * listen - 0.07 * pulse(after, 0, 0.25, 0.76)
  out.blink = Math.max(pulse(time, 0.91, 0.995, 1.12), pulse(after, 0.16, 0.24, 0.39))
  out.brow = 0.026 + 0.058 * listen
  return out
}
