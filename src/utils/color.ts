import { BackdropMode } from '../types'

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim()
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6)
  const num = parseInt(full, 16)
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('')
  )
}

function shiftBrightness(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex)
  if (amount >= 0) {
    return rgbToHex(r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount)
  }
  const f = 1 + amount
  return rgbToHex(r * f, g * f, b * f)
}

export function isDarkColor(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex)
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return lum < 0.5
}

export function buildBackdropCss(mode: BackdropMode, hex: string): { bg: string; isDark: boolean } {
  if (mode === 'transparent') {
    return {
      bg: 'repeating-conic-gradient(#e5e5ea 0% 25%, #f5f5f7 0% 50%) 50% / 20px 20px',
      isDark: false,
    }
  }
  if (mode === 'solid') {
    return {
      bg: hex,
      isDark: isDarkColor(hex),
    }
  }
  // Studio mode: Apple-style smooth radial cyclorama highlight + subtle edge vignette from ANY color!
  const dark = isDarkColor(hex)
  const center = shiftBrightness(hex, dark ? 0.14 : 0.35)
  const edge = shiftBrightness(hex, dark ? -0.35 : -0.09)
  return {
    bg: `radial-gradient(circle at 50% 42%, ${center} 0%, ${hex} 62%, ${edge} 100%)`,
    isDark: dark,
  }
}
