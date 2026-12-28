import type { HEADWEAR, EYEWEAR, JEWELRY } from './wardrobeCatalog'
import type { LIGHT_OPTIONS } from './styleCatalog'

export type SkinFinish = 'porcelain' | 'clay' | 'glossy' | 'chrome'
export type EyewearType = typeof EYEWEAR[number]['id']
export type HeadwearType = typeof HEADWEAR[number]['id']
export type EarringType = typeof JEWELRY[number]['id']
export type HardwareFinish = 'silver' | 'gunmetal'

export type UniversalTattooKind =
  | 'star'
  | 'heart'
  | 'bolt'
  | 'moon'
  | 'moth'
  | 'sigil'
  | 'tear'
  | 'runes'
  | 'freckles'
  | 'daisy' | 'diamond' | 'wave' | 'comet' | 'ivy'
  | 'sunburst' | 'bow' | 'wing' | 'cherry' | 'orbitInk'

export interface TattooAnchor {
  position: [number, number, number]
  normal: [number, number, number]
}

export interface TattooStamp {
  id: string
  kind: UniversalTattooKind
  /** Starting coordinates for existing presets. Placed stamps use the surface anchor. */
  u: number
  v: number
  anchor?: TattooAnchor
  /** Uniform stamp scale (0.4..2.0) */
  size: number
  /** Rotation in degrees (-180..180) */
  rotation: number
  /** Ink hex color */
  color: string
  /** Mirror symmetrically across left/right of face */
  mirrored: boolean
}

export type BackdropMode = 'studio'
export type LightingPreset = typeof LIGHT_OPTIONS[number]['id']
export type CameraAnglePreset = 'threeQuarter' | 'front' | 'back'

export type AnimeFxType = 'none' | 'sparkles' | 'heart' | 'sweat' | 'anger' | 'shock' | 'zzz'

export type CartoonAnimStyle =
  | 'calm'
  | 'bounce'
  | 'laugh'
  | 'jaunty'
  | 'snap'
  | 'recoil'
  | 'lean'
  | 'cocky'
  | 'squint'
  | 'tremble'
  | 'puff'
  | 'shy'
  | 'nod'
  | 'excited'

export interface MemojiConfig {
  skinColor: string
  skinFinish: SkinFinish
  skinNormalScale: number
  skinNormalSize: number
  sssStrength: number
  tattoos: TattooStamp[]
  tattooColor: string
  eyewear: EyewearType
  eyewearColor: string
  nosePatch: boolean
  nosePatchColor: string
  faceGems: boolean
  browBar: boolean
  hardwareFinish: HardwareFinish
  headwear: HeadwearType
  headwearColor: string
  beanieTrimColor: string | null
  earrings: EarringType
  earbuds: boolean
  earbudColor: string
  bubbleGum: boolean
  cigar: boolean
  butterfly: boolean
  powerAura: boolean
  ideaBulb: boolean
  vandalMask: boolean
  bgMode: BackdropMode
  bgColor: string
  lighting: LightingPreset
}

export interface StyleVibe {
  id: string
  label: string
  emoji: string
  presetId: string
  patch: Partial<MemojiConfig>
}

export interface HeadTransform {
  pitch: number
  yaw: number
  roll: number
  gazeX: number
  gazeY: number
}

export type BlendshapeMap = Record<string, number>

export interface ExpressionPreset {
  id: string
  label: string
  emoji: string
  animStyle: CartoonAnimStyle
  fxType?: AnimeFxType
  shapes: BlendshapeMap
  head?: Partial<HeadTransform>
}

export interface SceneCaptureState {
  freezePose: boolean
  hideTattooGizmo: boolean
  refreshTattooGizmo?: () => void
}

export interface SceneExporter {
  recordingCanvas: () => HTMLCanvasElement
  exportPng: (opts?: {
    scale?: number
    dieCutOutline?: boolean
    squarePfp?: { circle: HTMLElement; bgColor: string }
  }) => Promise<string | null>
  recordTurntable: (opts?: { durationMs?: number; bgColor?: string }) => Promise<Blob | null>
}
