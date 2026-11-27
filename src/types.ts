export type SkinFinish = 'porcelain' | 'clay' | 'glossy' | 'chrome'
export type EyewearType =
  | 'none'
  | 'round'
  | 'shades'
  | 'starShades'
  | 'visor'
  | 'nosePatch'
  | 'faceGems'
export type HeadwearType = 'none' | 'crown' | 'headphones' | 'beanie' | 'bucketHat' | 'halo'
export type EarringType =
  | 'none'
  | 'studs'
  | 'hoops'
  | 'discs'
  | 'crestRings'
  | 'hoopsRings'
  | 'discsRings'
export type MakeupStyle =
  | 'none'
  | 'editorialWing'
  | 'softGlam'
  | 'dollBlush'
  | 'glossyGoth'
  | 'cyberChrome'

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

export interface TattooStamp {
  id: string
  kind: UniversalTattooKind
  /** Cylindrical horizontal face surface coordinate (0.08..0.92, 0.5 = center nose) */
  u: number
  /** Vertical face surface coordinate (0.08..0.91, 0 = chin, 1 = forehead) */
  v: number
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
export type LightingPreset = 'apple' | 'warm' | 'neon' | 'rim' | 'noir'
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
  blushIntensity: number
  sssStrength: number
  makeup: MakeupStyle
  makeupColor: string
  lipGloss: number
  tattoos: TattooStamp[]
  tattooColor: string
  eyewear: EyewearType
  eyewearColor: string
  headwear: HeadwearType
  headwearColor: string
  earrings: EarringType
  bgMode: BackdropMode
  bgColor: string
  lighting: LightingPreset
  showAnimeFx: boolean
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

export interface SceneExporter {
  exportPng: (opts?: {
    scale?: number
    dieCutOutline?: boolean
    squarePfpBg?: string | null
  }) => Promise<string | null>
  recordTurntable: (opts?: { durationMs?: number; bgColor?: string }) => Promise<Blob | null>
}
