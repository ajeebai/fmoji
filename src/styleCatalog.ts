export const MAKEUP = [
  { id: 'none', label: 'Natural', icon: '✨' },
  { id: 'editorialWing', label: 'Editorial Wing', icon: '🪽' },
  { id: 'softGlam', label: 'Soft Glam', icon: '🌸' },
  { id: 'dollBlush', label: 'Doll Blush', icon: '🎀' },
  { id: 'glossyGoth', label: 'Glossy Goth', icon: '🖤' },
  { id: 'cyberChrome', label: 'Cyber Chrome', icon: '💿' },
  { id: 'graphicLiner', label: 'Graphic Liner', icon: '❯' },
  { id: 'floatingCrease', label: 'Floating Crease', icon: '⌒' },
  { id: 'watercolor', label: 'Watercolor Flush', icon: '🫧' },
  { id: 'sunburn', label: 'Sunlit Flush', icon: '☀️' },
  { id: 'sugarDots', label: 'Sugar Dots', icon: '⁙' },
  { id: 'electricTears', label: 'Electric Tears', icon: '💧' },
  { id: 'innerGlow', label: 'Inner Glow', icon: '✧' },
  { id: 'bottomLash', label: 'Lower Lash', icon: '﹏' },
  { id: 'ombréLip', label: 'Ombré Lip', icon: '💋' },
  { id: 'chromeStripe', label: 'Chrome Stripe', icon: '✦' },
] as const

// The presets define real key, fill and rim placements, with their own light ratios.
export const EDITION_LIGHTS = {
  skylight: { label: 'Skylight', key: '#e7f3ff', fill: '#b6cbe6', rim: '#ffffff', angle: -1, height: 4.8, powers: [2.0, 0.60, 1.45] },
  pearlescent: { label: 'Pearlescent', key: '#fff2fa', fill: '#f0ccde', rim: '#b0dcff', angle: -2.4, height: 2.3, powers: [2.5, 0.98, 2.10] },
  canopy: { label: 'Forest Canopy', key: '#f3ffe1', fill: '#95b995', rim: '#56a894', angle: -3.8, height: 4.2, powers: [2.73, 0.42, 1.22] },
  softbox: { label: 'Softbox', key: '#fffaf1', fill: '#e9eef9', rim: '#faf5ed', angle: 0.25, height: 2.2, powers: [1.62, 1.07, 0.67] },
  mint: { label: 'Mint Bounce', key: '#e3fbea', fill: '#81d6c0', rim: '#d5baf2', angle: 1.4, height: 3.4, powers: [2.15, 0.84, 1.65] },
} as const
type EditionLight = keyof typeof EDITION_LIGHTS

export const LIGHT_OPTIONS = [
  { id: 'apple', label: 'Apple' },
  { id: 'warm', label: 'Golden' },
  ...(Object.keys(EDITION_LIGHTS) as EditionLight[]).map((id) => ({ id, label: EDITION_LIGHTS[id].label })),
] as const
