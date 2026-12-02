import { EARBUDS, EYEWEAR, HEADWEAR, JEWELRY } from './wardrobeCatalog'
import { LIGHT_OPTIONS } from './styleCatalog'
import {
  ExpressionPreset,
  MemojiConfig,
  StyleVibe,
  TattooStamp,
  UniversalTattooKind,
} from './types'

/** Locked canonical Porcelain skin look for the deployed studio */
export const LOCKED_SKIN = {
  skinColor: '#f5f6fa',
  skinFinish: 'porcelain',
  sssStrength: 0.55,
  skinNormalScale: 0.6,
  skinNormalSize: 1,
} as const

export const UNIVERSAL_TATTOO_META: {
  kind: UniversalTattooKind
  label: string
  icon: string
  defaultU: number
  defaultV: number
  defaultSize: number
  defaultMirrored: boolean
}[] = [
  { kind: 'star', label: 'Star', icon: '✦', defaultU: 0.69, defaultV: 0.34, defaultSize: 0.85, defaultMirrored: false },
  { kind: 'heart', label: 'Heart', icon: '💖', defaultU: 0.68, defaultV: 0.33, defaultSize: 0.85, defaultMirrored: true },
  { kind: 'bolt', label: 'Bolt', icon: '⚡', defaultU: 0.70, defaultV: 0.34, defaultSize: 0.9, defaultMirrored: false },
  { kind: 'moon', label: 'Moon', icon: '🌙', defaultU: 0.5, defaultV: 0.65, defaultSize: 0.85, defaultMirrored: false },
  { kind: 'moth', label: 'Moth', icon: '🦋', defaultU: 0.5, defaultV: 0.66, defaultSize: 0.95, defaultMirrored: false },
  { kind: 'sigil', label: 'Sigil', icon: '🕸️', defaultU: 0.71, defaultV: 0.36, defaultSize: 0.92, defaultMirrored: true },
  { kind: 'tear', label: 'Tear', icon: '💧', defaultU: 0.66, defaultV: 0.35, defaultSize: 0.72, defaultMirrored: false },
  { kind: 'runes', label: 'Runes', icon: '🔱', defaultU: 0.5, defaultV: 0.66, defaultSize: 0.85, defaultMirrored: false },
  { kind: 'freckles', label: 'Freckles', icon: '✨', defaultU: 0.65, defaultV: 0.35, defaultSize: 1.0, defaultMirrored: true },
  { kind: 'daisy', label: 'Daisy', icon: '❀', defaultU: 0.69, defaultV: 0.34, defaultSize: 0.88, defaultMirrored: false },
  { kind: 'diamond', label: 'Diamond', icon: '◇', defaultU: 0.70, defaultV: 0.34, defaultSize: 0.88, defaultMirrored: true },
  { kind: 'wave', label: 'Wave', icon: '≈', defaultU: 0.69, defaultV: 0.34, defaultSize: 0.92, defaultMirrored: false },
  { kind: 'comet', label: 'Comet', icon: '☄', defaultU: 0.73, defaultV: 0.37, defaultSize: 0.90, defaultMirrored: false },
  { kind: 'ivy', label: 'Ivy', icon: '🌿', defaultU: 0.72, defaultV: 0.36, defaultSize: 0.92, defaultMirrored: true },
  { kind: 'sunburst', label: 'Sunburst', icon: '☀', defaultU: 0.67, defaultV: 0.34, defaultSize: 0.88, defaultMirrored: false },
  { kind: 'bow', label: 'Bow', icon: '🎀', defaultU: 0.69, defaultV: 0.34, defaultSize: 0.92, defaultMirrored: true },
  { kind: 'wing', label: 'Wing', icon: '🪽', defaultU: 0.73, defaultV: 0.38, defaultSize: 0.95, defaultMirrored: true },
  { kind: 'cherry', label: 'Cherries', icon: '🍒', defaultU: 0.68, defaultV: 0.35, defaultSize: 0.90, defaultMirrored: false },
  { kind: 'orbitInk', label: 'Planet', icon: '🪐', defaultU: 0.69, defaultV: 0.35, defaultSize: 0.95, defaultMirrored: false },
]

let stampCounter = 1
export function createTattooStamp(
  kind: UniversalTattooKind,
  color = '#1d1d1f',
  existingCount = 0
): TattooStamp {
  const meta = UNIVERSAL_TATTOO_META.find((m) => m.kind === kind) ?? UNIVERSAL_TATTOO_META[0]
  // Slight organic offset when adding multiple stamps so they don't stack invisibly on top of each other
  const stagger = (existingCount % 3) * 0.045
  return {
    id: `tat_${Date.now()}_${stampCounter++}`,
    kind,
    u: Math.min(0.86, Math.max(0.14, meta.defaultU + (existingCount % 2 === 1 ? -stagger : stagger))),
    v: Math.min(0.84, Math.max(0.14, meta.defaultV + (existingCount >= 2 ? 0.08 : 0))),
    size: meta.defaultSize,
    rotation: 0,
    color,
    mirrored: meta.defaultMirrored,
  }
}

export const DEFAULT_CONFIG: MemojiConfig = {
  ...LOCKED_SKIN,
  tattoos: [],
  tattooColor: '#1d1d1f',
  eyewear: 'none',
  eyewearColor: '#1d1d1f',
  nosePatch: false,
  nosePatchColor: '#f4c6a8',
  faceGems: false,
  browBar: false,
  hardwareFinish: 'silver',
  headwear: 'none',
  headwearColor: '#f5b82e',
  beanieTrimColor: null,
  earrings: 'none',
  earbuds: false,
  earbudColor: EARBUDS.color,
  bubbleGum: false,
  cigar: false,
  butterfly: false,
  powerAura: false,
  ideaBulb: false,
  vandalMask: false,
  bgMode: 'studio',
  bgColor: '#f2f3f7',
  lighting: 'apple',
}

export const BG_SWATCHES = [
  { name: 'Studio White', color: '#f2f3f7' },
  { name: 'Sky Cloud', color: '#dbeafe' },
  { name: 'Apricot', color: '#fbc19b' },
  { name: 'Lavender Mist', color: '#ede9fe' },
  { name: 'Mint Pop', color: '#d1fae5' },
  { name: 'Butter', color: '#fef3c7' },
  { name: 'Apple Blue', color: '#007aff' },
  { name: 'Deep Teal', color: '#0e4a66' },
  { name: 'Violet Glow', color: '#6d28d9' },
  { name: 'Rose Pink', color: '#ff375f' },
  { name: 'Midnight', color: '#141826' },
  { name: 'Paper', color: '#e8decf' },
  { name: 'Clay', color: '#c78267' },
  { name: 'Brick', color: '#823333' },
  { name: 'Oat', color: '#c6b497' },
  { name: 'Matcha', color: '#92a577' },
  { name: 'Pine', color: '#285238' },
  { name: 'Glacier', color: '#7abfcf' },
  { name: 'Marigold', color: '#eab33b' },
  { name: 'Plum', color: '#66516f' },
  { name: 'Petal', color: '#e5b5c1' },
]

export const ACCENT_SWATCHES = [
  { name: 'Space Black', color: '#1d1d1f' },
  { name: 'Starlight', color: '#e5e0d5' },
  { name: 'Gold', color: '#f5b82e' },
  { name: 'Apple Blue', color: '#007aff' },
  { name: 'Coral Red', color: '#ff3b5c' },
  { name: 'Purple', color: '#af52de' },
  { name: 'Mint', color: '#30d158' },
  { name: 'Denim', color: '#3b5b8c' },
]

export const TATTOO_SWATCHES = [
  { name: 'Carbon Ink', color: '#1d1d1f' },
  { name: 'Crimson Ink', color: '#e11d48' },
  { name: 'Cobalt Ink', color: '#2563eb' },
  { name: 'Gold Foil', color: '#eab308' },
  { name: 'White Ink', color: '#ffffff' },
  { name: 'Violet Ink', color: '#7c3aed' },
]

/** One-click curated showcase looks (all preserving the locked Porcelain skin recipe!) */
export const STYLE_VIBES: StyleVibe[] = [
  { id: 'backbeat', label: 'Backbeat Rapper', emoji: '🎙️', presetId: 'smirk', patch: {
    headwear: 'backbeatCap', headwearColor: '#312a47', eyewear: 'oval', eyewearColor: '#262137',
    earrings: 'chainLink', hardwareFinish: 'silver', bgColor: '#d8c7e8', lighting: 'pearlescent',
  } },
  { id: 'vandal', label: 'Vandal', emoji: '🥷', presetId: 'angry', patch: {
    vandalMask: true, headwear: 'beanie', headwearColor: '#302e3e', beanieTrimColor: '#211f2e',
    earrings: 'safetyPin', hardwareFinish: 'silver', bgColor: '#d4cdc1',
  } },
  { id: 'blackwater', label: 'Blackwater Pirate', emoji: '🏴‍☠️', presetId: 'smirk', patch: {
    eyewear: 'piratePatch', eyewearColor: '#3a2624', headwear: 'atelierCap', headwearColor: '#472e3d',
    earrings: 'hoops', hardwareFinish: 'silver', bgColor: '#adccd0',
  } },
  { id: 'badAdvice', label: 'Bad Advice', emoji: '😈', presetId: 'smirk', patch: {
    headwear: 'perchDevil', ideaBulb: true, bgColor: '#e7d8e8',
  } },
  { id: 'overcharge', label: 'Overcharge', emoji: '⚡', presetId: 'angry', patch: {
    eyewear: 'scouter', eyewearColor: '#cbcfc0', powerAura: true, bgColor: '#31384f',
  } },
  {
    id: 'pure',
    label: 'Pure',
    emoji: '🤍',
    presetId: 'neutral',
    patch: { ...DEFAULT_CONFIG, tattoos: [] },
  },
  {
    id: 'editorial',
    label: 'Halo Editorial',
    emoji: '🪩',
    presetId: 'smirk',
    patch: {
      ...LOCKED_SKIN,
      tattoos: [],
      faceGems: true,
      headwear: 'halo',
      headwearColor: '#ffe29c',
      earrings: 'discs',
      bgMode: 'studio',
      bgColor: '#0e4a66',
      lighting: 'pearlescent',
    },
  },
  {
    id: 'cozy',
    label: 'Cozy Knit',
    emoji: '🧶',
    presetId: 'happy',
    patch: {
      ...LOCKED_SKIN,
      tattoos: [
        {
          id: 'vibe_cozy_freckles',
          kind: 'freckles',
          u: 0.65,
          v: 0.35,
          size: 0.95,
          rotation: 0,
          color: '#854d0e',
          mirrored: true,
        },
      ],
      tattooColor: '#854d0e',
      nosePatch: true,
      headwear: 'beanie',
      headwearColor: '#007aff',
      earrings: 'hoops',
      bgMode: 'studio',
      bgColor: '#ffe6d5',
      lighting: 'warm',
    },
  },
  {
    id: 'cyber',
    label: 'Y2K Cyber',
    emoji: '⚡',
    presetId: 'tongue',
    patch: {
      ...LOCKED_SKIN,
      tattoos: [
        {
          id: 'vibe_cyber_sigil',
          kind: 'sigil',
          u: 0.71,
          v: 0.36,
          size: 0.9,
          rotation: -12,
          color: '#1d1d1f',
          mirrored: true,
        },
        {
          id: 'vibe_cyber_star',
          kind: 'star',
          u: 0.5,
          v: 0.65,
          size: 0.72,
          rotation: 0,
          color: '#1d1d1f',
          mirrored: false,
        },
      ],
      tattooColor: '#1d1d1f',
      eyewear: 'starShades',
      eyewearColor: '#ff3b5c',
      earbuds: true,
      earbudColor: '#e5e0d5',
      earrings: 'hoopsRings',
      bgMode: 'studio',
      bgColor: '#141826',
      lighting: 'skylight',
    },
  },
  {
    id: 'street',
    label: 'Streetwear',
    emoji: '🧢',
    presetId: 'wink',
    patch: {
      ...LOCKED_SKIN,
      tattoos: [
        {
          id: 'vibe_street_bolt',
          kind: 'bolt',
          u: 0.7,
          v: 0.34,
          size: 0.86,
          rotation: 8,
          color: '#1d1d1f',
          mirrored: false,
        },
      ],
      tattooColor: '#1d1d1f',
      eyewear: 'shades',
      eyewearColor: '#1d1d1f',
      headwear: 'watchCap',
      headwearColor: '#f1e5cd',
      earrings: 'hoopsRings',
      bgMode: 'studio',
      bgColor: '#dbeafe',
      lighting: 'apple',
    },
  },
  {
    id: 'kawaii',
    label: 'Royal Idol',
    emoji: '👑',
    presetId: 'hyped',
    patch: {
      ...LOCKED_SKIN,
      tattoos: [
        {
          id: 'vibe_kawaii_heart',
          kind: 'heart',
          u: 0.68,
          v: 0.33,
          size: 0.82,
          rotation: 10,
          color: '#e11d48',
          mirrored: true,
        },
      ],
      tattooColor: '#e11d48',
      eyewear: 'none',
      headwear: 'crown',
      headwearColor: '#f5b82e',
      earrings: 'discsRings',
      bgMode: 'studio',
      bgColor: '#ede9fe',
      lighting: 'apple',
    },
  },
  { id: 'sundayMarket', label: 'Sunday Market', emoji: '🥐', presetId: 'smirk', patch: {
    headwear: 'feltBeret', headwearColor: '#64475f', eyewear: 'panto', eyewearColor: '#31554c',
    earrings: 'pearlDrop', lighting: 'softbox', bgColor: '#eee3dd',
  } },
  { id: 'trackClub', label: 'Track Club', emoji: '🎾', presetId: 'happy', patch: {
    headwear: 'courtCap', headwearColor: '#849c78', eyewear: 'oval', eyewearColor: '#46394b',
    lighting: 'skylight', bgColor: '#dde5d2',
  } },
  { id: 'moonRadio', label: 'Moon Radio', emoji: '📡', presetId: 'sleepy', patch: {
    headwear: 'nightCap', headwearColor: '#4a457a', earrings: 'moonDrop',
    lighting: 'skylight', bgColor: '#383d64',
  } },
  { id: 'roseVinyl', label: 'Rose Vinyl', emoji: '🌹', presetId: 'tongue', patch: {
    headwear: 'petalCap', headwearColor: '#d780a0', eyewear: 'catline', eyewearColor: '#542a3a',
    earrings: 'ribbonDrop', lighting: 'pearlescent', bgColor: '#e6a5ae',
  } },
  { id: 'arcadeShift', label: 'Arcade Shift', emoji: '🕹️', presetId: 'hyped', patch: {
    headwear: 'rallyCap', headwearColor: '#9d3236',
    eyewear: 'arcade', eyewearColor: '#673781', earrings: 'orbitStud',
    lighting: 'mint', bgColor: '#442e64',
  } },
  { id: 'forestPost', label: 'Forest Post', emoji: '🌿', presetId: 'neutral', patch: {
    headwear: 'alpineHat', headwearColor: '#936936', eyewear: 'hexWire', eyewearColor: '#b7986a',
    earrings: 'chimeDrop', lighting: 'canopy', bgColor: '#98ae87',
  } },
  { id: 'littleParade', label: 'Little Parade', emoji: '🎺', presetId: 'laugh', patch: {
    headwear: 'paradeHat', headwearColor: '#372441', earrings: 'decoFan',
    lighting: 'warm', bgColor: '#e0aa70',
  } },
  { id: 'harborFog', label: 'Airmail', emoji: '✈', presetId: 'sus', patch: {
    headwear: 'dockCap', headwearColor: '#88472f', eyewear: 'orbit', eyewearColor: '#527588',
    earrings: 'safetyPin', hardwareFinish: 'silver', lighting: 'mint', bgColor: '#c6d6d3',
  } },
  { id: 'afterHours', label: 'After Hours', emoji: '🌃', presetId: 'smirk', patch: {
    headwear: 'newsboy', headwearColor: '#614e4d', eyewear: 'twinRail', eyewearColor: '#956642',
    earrings: 'onyxStud', hardwareFinish: 'gunmetal',
    lighting: 'softbox', bgColor: '#393044',
  } },
  { id: 'colorLab', label: 'Color Lab', emoji: '🎨', presetId: 'wink', patch: {
    headwear: 'atelierCap', headwearColor: '#ca583a', eyewear: 'kite', eyewearColor: '#519298',
    earrings: 'prismDrop', lighting: 'pearlescent', bgColor: '#e9d7ea',
  } },
  { id: 'lowTide', label: 'Low Tide', emoji: '⛵', presetId: 'smirk', patch: {
    headwear: 'paperBoat', headwearColor: '#fff0cf', earrings: 'rainCheck',
    hardwareFinish: 'silver', lighting: 'skylight', bgColor: '#b7d5e3',
  } },
  { id: 'lunchBreak', label: 'Lunch Break', emoji: '🐟', presetId: 'wink', patch: {
    headwear: 'sardineTin', headwearColor: '#3c8f80', eyewear: 'slideViewer', eyewearColor: '#51312d',
    earrings: 'lostKeys', lighting: 'softbox', bgColor: '#f5ce9d',
  } },
]

export const EXPRESSION_PRESETS: ExpressionPreset[] = [
  {
    id: 'neutral',
    label: 'Neutral',
    emoji: '🙂',
    animStyle: 'calm',
    fxType: 'none',
    shapes: {
      mouthSmileLeft: 0.08,
      mouthSmileRight: 0.08,
    },
    head: { pitch: 0, yaw: 0, roll: 0, gazeX: 0, gazeY: 0 },
  },
  {
    id: 'happy',
    label: 'Happy',
    emoji: '😄',
    animStyle: 'bounce',
    fxType: 'sparkles',
    shapes: {
      mouthSmileLeft: 1.0,
      mouthSmileRight: 0.94,
      cheekSquintLeft: 0.78,
      cheekSquintRight: 0.72,
      jawOpen: 0.5,
      browOuterUpLeft: 0.28,
      browOuterUpRight: 0.22,
    },
    head: { pitch: -0.06, yaw: 0.08, roll: -0.07, gazeX: -0.08, gazeY: 0.08 },
  },
  {
    id: 'laugh',
    label: 'Laugh',
    emoji: '😂',
    animStyle: 'laugh',
    fxType: 'sparkles',
    shapes: {
      eyeHappyLeft: 1.0,
      eyeHappyRight: 1.0,
      mouthSmileLeft: 1.0,
      mouthSmileRight: 1.0,
      cheekSquintLeft: 0.95,
      cheekSquintRight: 0.95,
      jawOpen: 0.86,
      browOuterUpLeft: 0.5,
      browOuterUpRight: 0.5,
    },
    head: { pitch: -0.15, yaw: 0.06, roll: 0.1, gazeX: 0, gazeY: 0 },
  },
  {
    id: 'tongue',
    label: 'Cheeky',
    emoji: '😜',
    animStyle: 'jaunty',
    fxType: 'sparkles',
    shapes: {
      jawOpen: 0.66,
      tongueOut: 1.0,
      mouthSmileLeft: 0.92,
      mouthSmileRight: 0.82,
      eyeHappyLeft: 1.0,
      cheekSquintLeft: 0.78,
      browOuterUpRight: 0.55,
      noseSneerLeft: 0.25,
    },
    head: { pitch: -0.04, yaw: -0.15, roll: 0.14, gazeX: 0.35, gazeY: 0.18 },
  },
  {
    id: 'wink',
    label: 'Wink',
    emoji: '😉',
    animStyle: 'snap',
    fxType: 'sparkles',
    shapes: {
      eyeHappyLeft: 1.0,
      mouthSmileLeft: 1.0,
      mouthSmileRight: 0.52,
      mouthLeft: 0.25,
      cheekSquintLeft: 0.82,
      browOuterUpRight: 0.45,
      jawOpen: 0.2,
    },
    head: { pitch: -0.04, yaw: -0.15, roll: 0.11, gazeX: 0.28, gazeY: 0.05 },
  },
  {
    id: 'surprised',
    label: 'Shocked',
    emoji: '😮',
    animStyle: 'recoil',
    fxType: 'shock',
    shapes: {
      jawOpen: 0.94,
      mouthFunnel: 0.38,
      eyeWideLeft: 1.0,
      eyeWideRight: 1.0,
      browInnerUp: 1.0,
      browOuterUpLeft: 0.85,
      browOuterUpRight: 0.85,
    },
    head: { pitch: -0.14, yaw: 0.02, roll: -0.03, gazeX: 0, gazeY: 0.15 },
  },
  {
    id: 'hyped',
    label: 'Hyped',
    emoji: '🤩',
    animStyle: 'excited',
    fxType: 'sparkles',
    shapes: {
      eyeWideLeft: 1.0,
      eyeWideRight: 1.0,
      mouthSmileLeft: 1.0,
      mouthSmileRight: 1.0,
      jawOpen: 0.78,
      browInnerUp: 0.75,
      browOuterUpLeft: 0.9,
      browOuterUpRight: 0.9,
      cheekSquintLeft: 0.58,
      cheekSquintRight: 0.58,
    },
    head: { pitch: -0.1, yaw: -0.08, roll: -0.1, gazeX: 0.1, gazeY: 0.22 },
  },
  {
    id: 'kiss',
    label: 'Kiss',
    emoji: '😘',
    animStyle: 'lean',
    fxType: 'heart',
    shapes: {
      mouthPucker: 1.0,
      eyeSleepyRight: 0.98,
      cheekSquintRight: 0.65,
      cheekSquintLeft: 0.25,
      browInnerUp: 0.35,
      browOuterUpLeft: 0.35,
    },
    head: { pitch: 0.05, yaw: 0.16, roll: -0.14, gazeX: -0.25, gazeY: 0.08 },
  },
  {
    id: 'smirk',
    label: 'Smirk',
    emoji: '😏',
    animStyle: 'cocky',
    fxType: 'none',
    shapes: {
      mouthSmileLeft: 1.0,
      mouthRight: 0.45,
      eyeSquintLeft: 0.64,
      eyeSquintRight: 0.42,
      browDownRight: 0.72,
      browOuterUpLeft: 0.75,
      cheekSquintLeft: 0.45,
    },
    head: { pitch: 0.06, yaw: -0.2, roll: 0.09, gazeX: 0.55, gazeY: 0.06 },
  },
  {
    id: 'sus',
    label: 'Sus',
    emoji: '🤨',
    animStyle: 'squint',
    fxType: 'sweat',
    shapes: {
      eyeSquintLeft: 0.82,
      eyeSquintRight: 0.38,
      browDownRight: 1.0,
      browOuterUpLeft: 1.0,
      mouthLeft: 0.52,
      mouthPucker: 0.42,
      noseSneerRight: 0.3,
    },
    head: { pitch: 0.08, yaw: 0.18, roll: -0.13, gazeX: -0.5, gazeY: 0.05 },
  },
  {
    id: 'angry',
    label: 'Fierce',
    emoji: '😠',
    animStyle: 'tremble',
    fxType: 'anger',
    shapes: {
      browDownLeft: 1.0,
      browDownRight: 1.0,
      noseSneerLeft: 0.95,
      noseSneerRight: 0.95,
      mouthFrownLeft: 0.95,
      mouthFrownRight: 0.95,
      eyeSquintLeft: 0.68,
      eyeSquintRight: 0.68,
      jawOpen: 0.38,
    },
    head: { pitch: 0.16, yaw: -0.05, roll: -0.05, gazeX: 0.08, gazeY: 0.3 },
  },
  {
    id: 'puff',
    label: 'Puffed',
    emoji: '😤',
    animStyle: 'puff',
    fxType: 'anger',
    shapes: {
      cheekPuff: 1.0,
      mouthPucker: 0.72,
      browDownLeft: 0.68,
      browDownRight: 0.68,
      noseSneerLeft: 0.35,
      noseSneerRight: 0.35,
      eyeWideLeft: 0.25,
      eyeWideRight: 0.25,
    },
    head: { pitch: 0.04, yaw: 0.14, roll: 0.09, gazeX: -0.42, gazeY: 0.12 },
  },
  {
    id: 'sad',
    label: 'Aww',
    emoji: '🥺',
    animStyle: 'shy',
    fxType: 'sweat',
    shapes: {
      browInnerUp: 1.0,
      mouthFrownLeft: 0.78,
      mouthFrownRight: 0.78,
      mouthPucker: 0.42,
      eyeWideLeft: 0.65,
      eyeWideRight: 0.65,
    },
    head: { pitch: 0.15, yaw: -0.1, roll: -0.14, gazeX: 0.18, gazeY: 0.42 },
  },
  {
    id: 'sleepy',
    label: 'Sleepy',
    emoji: '😴',
    animStyle: 'nod',
    fxType: 'zzz',
    shapes: {
      eyeSleepyLeft: 0.96,
      eyeSleepyRight: 0.96,
      jawOpen: 0.36,
      mouthFunnel: 0.46,
      browInnerUp: 0.28,
    },
    head: { pitch: 0.18, yaw: 0.08, roll: 0.16, gazeX: 0, gazeY: 0 },
  },
]

const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)]

/** Generates a tasteful curated surprise Fetumoji look + expression! */
export function generateRandomLook(): { config: MemojiConfig; presetId: string } {
  const headwear = pick(HEADWEAR.map(({ id }) => id))
  const eyewear = pick(EYEWEAR.map(({ id }) => id))
  const earrings = pick(JEWELRY.map(({ id }) => id))
  const tattooColor = pick(TATTOO_SWATCHES.slice(0, 4)).color
  const tattoos: TattooStamp[] =
    Math.random() > 0.32
      ? [createTattooStamp(pick(UNIVERSAL_TATTOO_META).kind, tattooColor, 0)]
      : []

  const lighting = pick(LIGHT_OPTIONS.map(({ id }) => id))
  const preset = pick(EXPRESSION_PRESETS)

  return {
    presetId: preset.id,
    config: {
      ...DEFAULT_CONFIG,
      ...LOCKED_SKIN,
      tattoos,
      tattooColor,
      eyewear,
      eyewearColor: pick(ACCENT_SWATCHES).color,
      nosePatch: Math.random() < 0.16,
      faceGems: Math.random() < 0.18,
      headwear,
      headwearColor: pick(ACCENT_SWATCHES).color,
      earrings,
      earbuds: Math.random() < 0.06,
      bgMode: 'studio',
      bgColor: pick(BG_SWATCHES).color,
      lighting,
    },
  }
}
