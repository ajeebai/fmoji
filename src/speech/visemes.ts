import type { ConversationEyes } from './conversationEyes'
import type { ConversationPresence } from './greetingPerformance'
import type { BlendshapeMap } from '../types'

export const MOUTH_CHANNELS = [
  'jawOpen', 'mouthPucker', 'mouthFunnel', 'mouthSmileLeft', 'mouthSmileRight',
  'mouthStretchLeft', 'mouthStretchRight', 'speechSeal', 'speechBite', 'speechTongue',
] as const

type Channel = typeof MOUTH_CHANNELS[number]
type VisemeWeights = Partial<Record<Channel, number>>

export const REST_SEAL = 0.82

export const VISEMES = {
  rest: { speechSeal: REST_SEAL },
  closed: { speechSeal: 1 },
  bite: { jawOpen: 0.16, speechBite: 1, mouthSmileLeft: 0.08, mouthSmileRight: 0.08, mouthStretchLeft: 0.12, mouthStretchRight: 0.12 },
  open: { jawOpen: 0.66, mouthStretchLeft: 0.12, mouthStretchRight: 0.12 },
  wide: { jawOpen: 0.22, mouthSmileLeft: 0.26, mouthSmileRight: 0.26, mouthStretchLeft: 0.36, mouthStretchRight: 0.36 },
  mid: { jawOpen: 0.43, mouthStretchLeft: 0.23, mouthStretchRight: 0.23 },
  round: { jawOpen: 0.48, mouthFunnel: 0.67, mouthPucker: 0.12 },
  purse: { jawOpen: 0.18, mouthPucker: 0.87, mouthFunnel: 0.18 },
  sh: { jawOpen: 0.21, mouthFunnel: 0.34, mouthPucker: 0.26 },
  tongue: { jawOpen: 0.24, speechTongue: 0.82 },
  teeth: { jawOpen: 0.11, mouthStretchLeft: 0.28, mouthStretchRight: 0.28 },
  soft: { jawOpen: 0.26, mouthFunnel: 0.11 },
} satisfies Record<string, VisemeWeights>

export type Viseme = keyof typeof VISEMES
export type MouthPose = Record<Channel, number>
export type VisemeCue = { at: number; shape: Viseme }
export type SpeechTrack = { duration: number; cues: VisemeCue[] }
export type SpeechSample = SpeechTrack & { id: string; text: string; audio: string }
export type SpeechDrive = {
  read: () => MouthPose | null
  eyes: () => ConversationEyes | null
  presence?: () => ConversationPresence | null
  stop: () => void
}

export const SPEECH_DRILLS: { name: string; shape: Viseme }[] = [
  { name: 'M / B / P', shape: 'closed' },
  { name: 'F / V', shape: 'bite' },
  { name: 'AH', shape: 'open' },
  { name: 'EE', shape: 'wide' },
  { name: 'OH', shape: 'round' },
  { name: 'OO', shape: 'purse' },
  { name: 'TH', shape: 'tongue' },
  { name: 'SH', shape: 'sh' },
]

const IPA: Record<string, Viseme[]> = {
  '': ['rest'], '_': ['rest'],
  m: ['closed'], b: ['closed'], p: ['closed'],
  f: ['bite'], v: ['bite'],
  θ: ['tongue'], ð: ['tongue'],
  s: ['teeth'], z: ['teeth'], t: ['teeth'], d: ['teeth'],
  ʃ: ['sh'], ʒ: ['sh'], tʃ: ['sh'], dʒ: ['sh'],
  i: ['wide'], ɪ: ['wide'], j: ['wide'],
  ɛ: ['mid'], ə: ['soft'], ʌ: ['mid'], ɜ: ['soft'], ɝ: ['soft'], ɚ: ['soft'],
  a: ['open'], ɑ: ['open'], æ: ['open'], ɐ: ['open'],
  o: ['round'], ɔ: ['round'], ɒ: ['round'], ʊ: ['purse'], u: ['purse'], w: ['purse'],
  l: ['soft'], n: ['soft'], ŋ: ['soft'], k: ['soft'], g: ['soft'], h: ['soft'],
  ɹ: ['soft'], r: ['soft'],
  eɪ: ['mid', 'wide'], aɪ: ['open', 'wide'], aʊ: ['open', 'purse'],
  oʊ: ['round', 'purse'], ɔɪ: ['round', 'wide'], əʊ: ['soft', 'purse'],
}

export function makeMouthPose(): MouthPose {
  return Object.fromEntries(MOUTH_CHANNELS.map((key) => [key, 0])) as MouthPose
}

export function setMouthPose(out: MouthPose, shape: Viseme) {
  const weights: VisemeWeights = VISEMES[shape]
  for (const key of MOUTH_CHANNELS) out[key] = weights[key] ?? 0
}

/** Build a timeline from audio-relative IPA onsets. Providers with their own
 * viseme timings can supply the same sorted cue format directly. */
export function compileVisemes(duration: number, marks: [number, string][]): SpeechTrack {
  const cues: VisemeCue[] = [{ at: 0, shape: 'rest' }]
  const sorted = marks.filter(([at]) => Number.isFinite(at) && at >= 0 && at <= duration)
    .sort(([a], [b]) => a - b)
  const add = (at: number, shape: Viseme) => {
    const previous = cues[cues.length - 1]
    if (at === previous.at) previous.shape = shape
    else if (shape !== previous.shape) cues.push({ at, shape })
  }

  sorted.forEach(([at, symbol], i) => {
    const phoneme = symbol.replace(/[ˈˌːˑ͡]/g, '')
    const [first, second] = IPA[phoneme] ?? ['soft']
    add(at, first)
    const end = sorted[i + 1]?.[0] ?? duration
    if (second && end - at >= 0.055) add(at + (end - at) * 0.56, second)
  })
  add(duration, 'rest')
  return { cues, duration }
}

export function sampleSpeech(track: SpeechTrack, time: number, out: MouthPose, amount = 1): MouthPose {
  if (!Number.isFinite(time) || time < 0 || time >= track.duration || !track.cues.length) {
    setMouthPose(out, 'rest')
    return out
  }
  const { cues } = track
  let lo = 0
  let hi = cues.length
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (cues[mid].at <= time) lo = mid
    else hi = mid
  }

  const current = cues[lo]
  const next = cues[lo + 1]
  const a: VisemeWeights = VISEMES[current.shape]
  const b: VisemeWeights = next ? VISEMES[next.shape] : a
  let blend = 0
  if (next) {
    // Lead into contact shapes so the lips touch on M/B/P and F/V.
    const contact = next.shape === 'closed' || next.shape === 'bite'
    const lead = Math.min(contact ? 0.064 : 0.048, (next.at - current.at) * 0.59)
    const t = lead > 0 ? Math.max(0, Math.min(1, 1 - (next.at - time) / lead)) : 0
    blend = t * t * (3 - 2 * t)
  }
  const strength = Math.max(0, Math.min(1, amount))
  for (const key of MOUTH_CHANNELS) {
    const from = a[key] ?? 0
    const to = b[key] ?? 0
    const scale = key === 'speechSeal' || key === 'speechBite' ? 1 : strength
    out[key] = scale * (from + (to - from) * blend)
  }
  return out
}

export function isSpeechChannel(name: string): name is Channel {
  return name in SPEECH_WEIGHT_KEYS
}

const SPEECH_WEIGHT_KEYS: BlendshapeMap = Object.assign(Object.create(null), makeMouthPose())

export async function loadSpeechSamples(signal: AbortSignal): Promise<SpeechSample[]> {
  const response = await fetch('/speech/samples.json', { signal })
  if (!response.ok) throw new Error('Could not load the speech samples.')
  const raw: unknown = await response.json()
  if (!Array.isArray(raw) || !raw.length) throw new Error('The speech library is empty.')
  return raw.map((entry) => {
    if (
      typeof entry?.id !== 'string' || typeof entry.text !== 'string' ||
      typeof entry.audio !== 'string' || !entry.audio.startsWith('/speech/') ||
      typeof entry.duration !== 'number' || !Number.isFinite(entry.duration) || entry.duration <= 0 ||
      !Array.isArray(entry.phonemes) ||
      !entry.phonemes.every((mark: unknown) => Array.isArray(mark) && mark.length === 2 &&
        typeof mark[0] === 'number' && typeof mark[1] === 'string')
    ) throw new Error('A speech sample contains invalid timing data.')
    return {
      id: entry.id, text: entry.text, audio: entry.audio,
      ...compileVisemes(entry.duration, entry.phonemes),
    }
  })
}
