import edition from './wardrobeEdition.json'

function editionItems<T extends Record<string, { label: string; icon: string; group: string; color: string }>>(items: T) {
  return (Object.keys(items) as (keyof T & string)[]).map((id) => {
    const { label, icon, group, color } = items[id]
    return { id, label, icon, product: [group], color }
  })
}

export const EDITION_HEADWEAR = editionItems(edition.headwear)
export const EDITION_EYEWEAR = editionItems(edition.eyewear)
export const EDITION_JEWELRY = editionItems(edition.jewelry)

export const HEADWEAR = [
  { id: 'none', label: 'None' },
  { id: 'beanie', label: 'Knit Beanie', icon: '🧶', product: ['Acc_Beanie'] },
  EDITION_HEADWEAR[0],
  { id: 'windUpKey', label: 'Wind-up Key', icon: '🗝️', product: ['Acc_WindUpKey'], color: '#b98c54' },
  { id: 'crown', label: 'Royal Crown', icon: '👑', product: ['Acc_Crown'] },
  { id: 'perchDevil', label: 'Perch Devil', icon: '😈', product: ['Acc_PerchDevil'] },
  { id: 'halo', label: 'Halo', icon: '😇', product: ['Acc_Halo'] },
  ...EDITION_HEADWEAR.slice(1),
] as const

export const EYEWEAR = [
  { id: 'none', label: 'None' },
  { id: 'round', label: 'Apple Round', icon: '👓', product: ['Acc_GlassesRound'] },
  { id: 'browline', label: 'Browline Frames', icon: '👓', product: ['Acc_Browline'] },
  { id: 'shades', label: 'Tortoise Shades', icon: '🕶️', product: ['Acc_Shades'] },
  { id: 'starShades', label: 'Star Shades', icon: '🌟', product: ['Acc_StarShades'] },
  { id: 'visor', label: 'Cyber Visor', icon: '🥽', product: ['Acc_Visor'] },
  { id: 'piratePatch', label: 'Pirate Eye Patch', icon: '🏴‍☠️', product: ['Acc_PiratePatch'], color: '#3a2624' },
  { id: 'scouter', label: 'DBZ Scouter', icon: '🟢', product: ['Acc_Scouter'], color: '#cbcfc0' },
  ...EDITION_EYEWEAR,
] as const

export const JEWELRY = [
  { id: 'none', label: 'None' },
  { id: 'earCuffs', label: 'Double-Rail Cuffs', icon: '💍', product: ['Acc_EarCuffs'] },
  { id: 'discs', label: 'Marble Discs', icon: '🪩', product: ['Acc_EditorialDiscs'] },
  { id: 'hoops', label: 'Chrome Hoops', icon: '⭕', product: ['Acc_EarHoops'] },
  { id: 'studs', label: 'Chrome Studs', icon: '✨', product: ['Acc_EarStuds'] },
  { id: 'crestRings', label: 'Crest Rings', icon: '💍', product: ['Acc_CrestRings'] },
  ...EDITION_JEWELRY,
] as const

export const EARBUDS = { id: 'earbuds', label: 'Y2K Pods', icon: '🎧', product: ['Acc_Headphones'], color: '#a9baf4' } as const

export const FACE_DETAILS = [
  { id: 'vandalMask', label: 'Vandal Bandana', icon: '🥷', product: ['Acc_Vandal'] },
  { id: 'nosePatch', label: 'Band-Aid', icon: '🩹', product: ['Acc_NosePatch'] },
  { id: 'faceGems', label: 'Face Gems', icon: '💎', product: ['Acc_FaceGems'] },
  { id: 'browBar', label: 'Enamel Brow Bar', icon: '✨', product: ['Acc_BrowBar'] },
] as const
