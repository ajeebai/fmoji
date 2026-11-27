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
export type FaceTattooType =
  | 'none'
  | 'starFreckles'
  | 'cyberSigil'
  | 'cheekHearts'
  | 'teardrop'
  | 'lightning'
  | 'tribalLines'
export type BackdropMode = 'studio' | 'solid' | 'transparent'
export type LightingPreset =
  | 'apple'
  | 'warm'
  | 'neon'
  | 'rim'
  | 'softbox'
  | 'anime'
  | 'noir'
  | 'pastel'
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
  skinNormalScale: number // 0..1 depth of real micro_normal.jpg skin grain & derived micro-roughness/spec
  skinNormalSize: number // 1..100 grain size (1 = fine silk, 100 = bold clay)
  blushIntensity: number // 0..1 smooth vertex-color skin blush
  sssStrength: number // 0..1 backlit pink/rose subsurface translucency on ears/crests/nose
  makeup: MakeupStyle
  makeupColor: string
  lipGloss: number // 0..1 editorial wet glass-lip specular shine
  tattoo: FaceTattooType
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

export interface SavedLook {
  id: string
  name: string
  emoji: string
  presetId: string
  config: MemojiConfig
  createdAt: number
}

export interface SceneExporter {
  exportPng: (opts?: { scale?: number; dieCutOutline?: boolean }) => Promise<string | null>
  recordTurntable: (opts?: { durationMs?: number; bgColor?: string }) => Promise<Blob | null>
}
