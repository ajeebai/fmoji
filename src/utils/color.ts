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

export function studioBackdrop(hex: string) {
  const isDark = isDarkColor(hex)
  return {
    x: 0.5,
    y: 0.42,
    stops: [
      [0, shiftBrightness(hex, isDark ? 0.14 : 0.35)],
      [0.62, hex],
      [1, shiftBrightness(hex, isDark ? -0.35 : -0.09)],
    ] as const,
    isDark,
  }
}

export function buildBackdropCss(_mode: BackdropMode, hex: string): { bg: string; isDark: boolean } {
  const { x, y, stops, isDark } = studioBackdrop(hex)
  return {
    bg: `radial-gradient(circle at ${x * 100}% ${y * 100}%, ${stops.map(([offset, color]) => `${color} ${offset * 100}%`).join(', ')})`,
    isDark,
  }
}
