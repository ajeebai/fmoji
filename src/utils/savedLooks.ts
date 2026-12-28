import { EYEWEAR, HEADWEAR, JEWELRY } from '../wardrobeCatalog'
import { LIGHT_OPTIONS } from '../styleCatalog'
import { DEFAULT_CONFIG, EXPRESSION_PRESETS, UNIVERSAL_TATTOO_META } from '../presets'
import type { BlendshapeMap, CameraAnglePreset, HeadTransform, MemojiConfig, TattooStamp } from '../types'
import { TATTOO_CAPACITY } from './faceArtCanvas'

const CURRENT_LOOK_KEY = 'fetumoji.studio'
const NAMED_LOOK_PREFIX = 'fetumoji.look.'

export interface LookSnapshot {
  config: MemojiConfig
  presetId: string
  shapes: BlendshapeMap
  head: HeadTransform
  cameraView: CameraAnglePreset
}

export interface NamedLook {
  name: string
  look: LookSnapshot
}

export const NEUTRAL_HEAD: HeadTransform = { pitch: 0, yaw: 0, roll: 0, gazeX: 0, gazeY: 0 }

const DEFAULT_LOOK: LookSnapshot = {
  config: DEFAULT_CONFIG,
  presetId: 'neutral',
  shapes: { mouthSmileLeft: 0.08, mouthSmileRight: 0.08 },
  head: NEUTRAL_HEAD,
  cameraView: 'threeQuarter',
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function number(value: unknown, fallback: number, min: number, max: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
}

function color(value: unknown, fallback: string) {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : fallback
}

function choice<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.find((option) => option === value) ?? fallback
}

function coordinates(value: unknown): [number, number, number] | null {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite)) return null
  return [value[0], value[1], value[2]]
}

function readTattoos(value: unknown): TattooStamp[] {
  if (!Array.isArray(value)) return []
  const stamps: TattooStamp[] = []
  for (const entry of value.slice(-TATTOO_CAPACITY)) {
    const stamp = record(entry)
    const meta = UNIVERSAL_TATTOO_META.find(({ kind }) => kind === stamp.kind)
    if (!meta || typeof stamp.id !== 'string' || !stamp.id || stamps.some(({ id }) => id === stamp.id)) continue
    const anchor = record(stamp.anchor)
    const position = coordinates(anchor.position)
    const normal = coordinates(anchor.normal)
    stamps.push({
      id: stamp.id,
      kind: meta.kind,
      u: number(stamp.u, meta.defaultU, 0, 1),
      v: number(stamp.v, meta.defaultV, 0, 1),
      size: number(stamp.size, meta.defaultSize, 0.4, 2),
      rotation: number(stamp.rotation, 0, -180, 180),
      color: color(stamp.color, DEFAULT_CONFIG.tattooColor),
      mirrored: typeof stamp.mirrored === 'boolean' ? stamp.mirrored : meta.defaultMirrored,
      anchor: position && normal && Math.hypot(...normal) > 0.01 ? { position, normal } : undefined,
    })
  }
  return stamps
}

function readLook(value: unknown): LookSnapshot {
  const look = record(value)
  const config = record(look.config)
  const head = record(look.head)
  const shapes = Object.fromEntries(
    Object.entries(record(look.shapes))
      .filter(([key, value]) => /^[a-z][a-zA-Z]+$/.test(key) && typeof value === 'number' && Number.isFinite(value))
      .map(([key, value]) => [key, number(value, 0, 0, 1)])
  )
  const preset = EXPRESSION_PRESETS.find(({ id }) => id === look.presetId)
  // Older versions saved the bubble button's fixed puff as a Custom pose.
  const fixedBubblePose = config.bubbleGum === true && look.presetId === 'custom' &&
    Object.keys(shapes).length === 4 && shapes.cheekPuff === 1 && shapes.mouthPucker === 0.74 &&
    shapes.mouthFunnel === 0.10 && shapes.browOuterUpLeft === 0.24 &&
    head.yaw === 0.10 && head.roll === -0.035 && head.gazeX === -0.14 && head.gazeY === -0.18 && head.pitch === 0
  const presetId = look.presetId === 'captured' ? 'captured' : look.presetId === 'custom' && !fixedBubblePose ? 'custom' : preset?.id ?? 'neutral'
  const savedHead = fixedBubblePose ? DEFAULT_LOOK.head : head
  const legacyPatchColor = config.eyewear === 'nosePatch' && config.eyewearColor !== DEFAULT_CONFIG.eyewearColor
    ? config.eyewearColor : undefined
  const wasBucketHat = config.headwear === 'bucketHat'
  const hadHeadphones = config.headwear === 'headphones'
  return {
    config: {
      ...DEFAULT_CONFIG,
      tattoos: readTattoos(config.tattoos),
      tattooColor: color(config.tattooColor, DEFAULT_CONFIG.tattooColor),
      eyewear: choice(config.eyewear, EYEWEAR.map(({ id }) => id), 'none'),
      eyewearColor: color(config.eyewearColor, DEFAULT_CONFIG.eyewearColor),
      nosePatch: typeof config.nosePatch === 'boolean' ? config.nosePatch : config.eyewear === 'nosePatch',
      nosePatchColor: color(config.nosePatchColor ?? legacyPatchColor, DEFAULT_CONFIG.nosePatchColor),
      faceGems: typeof config.faceGems === 'boolean' ? config.faceGems : config.eyewear === 'faceGems',
      browBar: config.browBar === true,
      hardwareFinish: choice(config.hardwareFinish, ['silver', 'gunmetal'], DEFAULT_CONFIG.hardwareFinish),
      beanieTrimColor: config.beanieTrimColor ? color(config.beanieTrimColor, DEFAULT_CONFIG.headwearColor) : null,
      headwear: choice(wasBucketHat ? 'feltBeret' : config.headwear, HEADWEAR.map(({ id }) => id), 'none'),
      headwearColor: color(config.headwearColor, DEFAULT_CONFIG.headwearColor),
      earrings: choice(config.earrings, JEWELRY.map(({ id }) => id), 'none'),
      earbuds: typeof config.earbuds === 'boolean' ? config.earbuds : hadHeadphones,
      earbudColor: color(config.earbudColor ?? (hadHeadphones ? config.headwearColor : undefined), DEFAULT_CONFIG.earbudColor),
      bubbleGum: config.bubbleGum === true,
      cigar: config.cigar === true,
      butterfly: config.butterfly === true,
      powerAura: config.powerAura === true,
      ideaBulb: config.ideaBulb === true,
      vandalMask: config.vandalMask === true,
      bgColor: color(config.bgColor, DEFAULT_CONFIG.bgColor),
      lighting: choice(config.lighting, LIGHT_OPTIONS.map(({ id }) => id), 'apple'),
    },
    presetId,
    shapes: look.shapes && !fixedBubblePose ? shapes : preset?.shapes ?? DEFAULT_LOOK.shapes,
    head: {
      pitch: number(savedHead.pitch, preset?.head?.pitch ?? 0, -1, 1),
      yaw: number(savedHead.yaw, preset?.head?.yaw ?? 0, -1, 1),
      roll: number(savedHead.roll, preset?.head?.roll ?? 0, -1, 1),
      gazeX: number(savedHead.gazeX, preset?.head?.gazeX ?? 0, -1, 1),
      gazeY: number(savedHead.gazeY, preset?.head?.gazeY ?? 0, -1, 1),
    },
    cameraView: choice(look.cameraView, ['threeQuarter', 'front', 'back'], 'threeQuarter'),
  }
}

function readNamedLooks(stored: unknown): NamedLook[] {
  const looks = new Map<string, NamedLook>()
  const add = (entry: unknown) => {
    const saved = record(entry)
    if (typeof saved.name !== 'string' || !saved.name.trim() || !saved.look) return
    const name = saved.name.trim().slice(0, 40)
    looks.set(name.toLowerCase(), { name, look: readLook(saved.look) })
  }

  if (Array.isArray(stored)) stored.forEach(add)
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index)
    if (!key?.startsWith(NAMED_LOOK_PREFIX)) continue
    try {
      add(JSON.parse(localStorage.getItem(key) ?? 'null'))
    } catch {
      // A malformed item has no effect on other looks.
    }
  }
  return Array.from(looks.values()).sort((a, b) => a.name.localeCompare(b.name))
}

export function readStudio(): { current: LookSnapshot; looks: NamedLook[] } {
  try {
    let stored: Record<string, unknown> = {}
    try {
      stored = record(JSON.parse(localStorage.getItem(CURRENT_LOOK_KEY) ?? 'null'))
    } catch {
      // A damaged autosave has no effect on named looks.
    }
    return {
      current: stored.version === 1 ? readLook(stored.current) : DEFAULT_LOOK,
      looks: readNamedLooks(stored.version === 1 ? stored.looks : undefined),
    }
  } catch {
    return { current: DEFAULT_LOOK, looks: [] }
  }
}

export function watchNamedLooks(onChange: (looks: NamedLook[]) => void) {
  const update = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(NAMED_LOOK_PREFIX)) onChange(readStudio().looks)
  }
  window.addEventListener('storage', update)
  return () => window.removeEventListener('storage', update)
}

export function writeCurrentLook(current: LookSnapshot): void {
  try {
    let stored: Record<string, unknown> = {}
    try {
      stored = record(JSON.parse(localStorage.getItem(CURRENT_LOOK_KEY) ?? 'null'))
    } catch {
      // Replace a damaged autosave on the next successful edit.
    }
    // Keep any named looks stored by the original single-key format.
    const looks = stored.version === 1 && Array.isArray(stored.looks) ? stored.looks : undefined
    localStorage.setItem(CURRENT_LOOK_KEY, JSON.stringify({ version: 1, current, looks }))
  } catch {
    // The studio can still be used when browser storage is unavailable.
  }
}

export function writeNamedLook(named: NamedLook): string | null {
  try {
    if (readStudio().looks.some(({ name }) => name.toLowerCase() === named.name.toLowerCase())) {
      return 'A look with this name already exists.'
    }
    const key = NAMED_LOOK_PREFIX + encodeURIComponent(named.name.toLowerCase())
    localStorage.setItem(key, JSON.stringify(named))
    return null
  } catch {
    return 'This browser could not save the look.'
  }
}
