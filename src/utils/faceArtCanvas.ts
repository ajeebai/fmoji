import * as THREE from 'three'
import { TattooStamp, UniversalTattooKind } from '../types'

export const TATTOO_CAPACITY = 6
const TATTOO_TILE = 128
const TATTOO_COLUMNS = 3
const TATTOO_ROWS = 2

function hexToRgba(hex: string, alpha: number): string {
  const c = new THREE.Color(hex)
  return `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${alpha})`
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  rot = 0
) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(rot)
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const r = i % 2 === 0 ? rOuter : rInner
    const x = Math.cos(a) * r
    const y = Math.sin(a) * r
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function drawMiniHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, rot = 0) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(rot)
  ctx.beginPath()
  ctx.moveTo(0, s * 0.48)
  ctx.bezierCurveTo(s * 0.88, -s * 0.1, s * 0.92, -s * 0.86, s * 0.36, -s * 0.86)
  ctx.bezierCurveTo(s * 0.12, -s * 0.86, 0, -s * 0.56, 0, -s * 0.42)
  ctx.bezierCurveTo(0, -s * 0.56, -s * 0.12, -s * 0.86, -s * 0.36, -s * 0.86)
  ctx.bezierCurveTo(-s * 0.92, -s * 0.86, -s * 0.88, -s * 0.1, 0, s * 0.48)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

// Line-art and solid stamps use the same coordinate frame as the original motifs.
const ADDITIONAL_INK: Partial<Record<UniversalTattooKind, { fill?: string; line?: string }>> = {
  daisy: { fill: 'M 0 -7 C -22 -22 -11 -42 0 -37 C 11 -42 23 -23 0 -7 M 7 0 C 23 -24 43 -11 37 0 C 43 11 25 24 7 0 M 0 7 C 24 23 11 41 0 37 C -11 41 -24 23 0 7 M -7 0 C -25 24 -43 11 -37 0 C -43 -11 -24 -24 -7 0', line: 'M 6 0 A 6 6 0 1 0 -6 0 A 6 6 0 1 0 6 0' },
  diamond: { line: 'M 0 -42 L 28 -17 L 0 34 L -28 -17 Z M -28 -17 H 28 M 0 -42 L -12 -17 L 0 34 L 12 -17 Z M 34 6 V 20 M 27 13 H 41' },
  wave: { line: 'M -44 10 C -17 10 -14 -23 7 -27 C 24 -30 27 -10 11 -6 C 20 -1 31 0 42 -3 M -45 24 C -21 26 -14 5 4 7 C 17 9 21 22 39 20' },
  comet: { fill: 'M 16 -38 L 21 -19 L 42 -19 L 27 -7 L 33 12 L 16 2 L 0 12 L 4 -7 L -11 -19 L 10 -19 Z', line: 'M -9 2 L -39 26 M 6 12 L -22 38 M -19 -9 L -46 9' },
  ivy: { fill: 'M -8 16 C -34 18 -37 -2 -37 -18 C -16 -13 -2 -1 -8 16 M 6 -1 C 3 -24 18 -31 40 -34 C 34 -15 22 -1 6 -1 M 14 -15 C -3 -25 1 -39 13 -47 C 20 -35 26 -22 14 -15', line: 'M -30 35 Q 10 17 23 -31' },
  sunburst: { line: 'M 16 0 A 16 16 0 1 0 -16 0 A 16 16 0 1 0 16 0 M 0 -27 V -43 M 0 27 V 43 M -27 0 H -43 M 27 0 H 43 M -21 -21 L -31 -31 M 21 -21 L 31 -31 M -21 21 L -31 31 M 21 21 L 31 31' },
  bow: { line: 'M -4 -5 C -38 -40 -45 -1 -25 4 L -4 2 M 4 -5 C 38 -40 45 -1 25 4 L 4 2 M -2 5 Q -5 24 -21 38 M 2 5 Q 5 24 21 38 M -5 -6 Q 0 -9 5 -6 L 5 6 Q 0 10 -5 6 Z' },
  wing: { line: 'M -37 28 Q -40 -3 40 -36 Q 37 -21 4 -9 Q 29 -18 34 -16 Q 25 -2 1 6 Q 21 0 23 4 Q 18 15 -4 20 Q 10 16 10 24 Q -13 42 -37 28 Z' },
  cherry: { fill: 'M -3 24 A 16 16 0 1 1 -35 24 A 16 16 0 1 1 -3 24 M 33 16 A 16 16 0 1 1 1 16 A 16 16 0 1 1 33 16 M 5 -35 Q 27 -48 41 -34 Q 24 -23 5 -35', line: 'M -19 15 Q 5 -4 5 -35 Q 6 -8 17 13' },
  orbitInk: { line: 'M 22 0 A 22 22 0 1 0 -22 0 A 22 22 0 1 0 22 0 M -14 -13 C -52 5 -51 21 -14 17 C 18 13 51 -3 45 -12 C 42 -17 28 -15 19 -12 M 34 19 V 33 M 27 26 H 41' },
}

/** Draw a draggable tattoo centered at (0, 0). */
function drawUniversalMotif(
  ctx: CanvasRenderingContext2D,
  kind: UniversalTattooKind,
  color: string
) {
  const ink = hexToRgba(color, 0.9)
  const inkSoft = hexToRgba(color, 0.56)
  ctx.fillStyle = ink
  ctx.strokeStyle = ink
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  const addition = ADDITIONAL_INK[kind]
  if (addition) {
    ctx.lineWidth = 4
    if (addition.fill) ctx.fill(new Path2D(addition.fill))
    if (addition.line) ctx.stroke(new Path2D(addition.line))
    return
  }

  if (kind === 'star') {
    drawFourPointStar(ctx, 0, 0, 36, 9.5, 0)
    drawFourPointStar(ctx, 32, -24, 13, 3.6, 0.25)
    ctx.beginPath()
    ctx.arc(-28, 22, 4.2, 0, Math.PI * 2)
    ctx.fill()
  } else if (kind === 'heart') {
    drawMiniHeart(ctx, 0, 4, 34, 0)
    drawMiniHeart(ctx, 34, -22, 13, 0.25)
    ctx.beginPath()
    ctx.arc(-28, -16, 4, 0, Math.PI * 2)
    ctx.fill()
  } else if (kind === 'bolt') {
    ctx.beginPath()
    ctx.moveTo(10, -44)
    ctx.lineTo(-22, 2)
    ctx.lineTo(4, 2)
    ctx.lineTo(-14, 46)
    ctx.lineTo(26, -6)
    ctx.lineTo(0, -6)
    ctx.closePath()
    ctx.fill()
  } else if (kind === 'moon') {
    // Crisp editorial crescent moon + micro star!
    ctx.beginPath()
    ctx.arc(0, 0, 32, 0.45, Math.PI * 2 - 0.45, false)
    ctx.arc(13, -4, 24, Math.PI * 2 - 0.65, 0.65, true)
    ctx.closePath()
    ctx.fill()
    drawFourPointStar(ctx, 20, -2, 12, 3.2, 0)
  } else if (kind === 'moth') {
    // Symmetrical editorial cyber-moth / butterfly!
    for (const s of [-1, 1]) {
      ctx.save()
      ctx.scale(s, 1)
      ctx.beginPath()
      ctx.moveTo(3, -8)
      ctx.bezierCurveTo(22, -40, 52, -32, 46, -4)
      ctx.bezierCurveTo(42, 12, 20, 12, 4, 4)
      ctx.closePath()
      ctx.fill()

      ctx.beginPath()
      ctx.moveTo(3, 6)
      ctx.bezierCurveTo(24, 12, 38, 34, 20, 38)
      ctx.bezierCurveTo(10, 40, 4, 26, 2, 16)
      ctx.closePath()
      ctx.fill()

      // Delicate antenna
      ctx.lineWidth = 3.2
      ctx.beginPath()
      ctx.moveTo(2, -16)
      ctx.quadraticCurveTo(12, -32, 18, -36)
      ctx.stroke()
      ctx.restore()
    }
    // Moth body + inner wing dots (cutout effect via soft highlight)
    ctx.beginPath()
    ctx.ellipse(0, 4, 4.5, 22, 0, 0, Math.PI * 2)
    ctx.fill()
  } else if (kind === 'sigil') {
    // Sharp calligraphic Y2K cybersigilism tribal sweep
    ctx.lineWidth = 4.8
    ctx.beginPath()
    ctx.moveTo(-48, 12)
    ctx.bezierCurveTo(-18, -28, 18, -28, 48, 12)
    ctx.stroke()

    ctx.lineWidth = 3.8
    ctx.beginPath()
    ctx.moveTo(-36, -18)
    ctx.quadraticCurveTo(0, 26, 36, -18)
    ctx.stroke()

    ctx.lineWidth = 3.2
    ctx.beginPath()
    ctx.moveTo(0, -38)
    ctx.lineTo(0, 38)
    ctx.stroke()
    drawFourPointStar(ctx, 0, -2, 17, 4.2, 0)
  } else if (kind === 'tear') {
    // Crisp gothic teardrop + accent micro-dot above
    ctx.beginPath()
    ctx.moveTo(0, -30)
    ctx.bezierCurveTo(22, 6, 20, 34, 0, 34)
    ctx.bezierCurveTo(-20, 34, -22, 6, 0, -30)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.arc(0, -42, 4.5, 0, Math.PI * 2)
    ctx.fill()
  } else if (kind === 'runes') {
    // Minimalist geometric editorial rune (clean balanced lines + diamond + dot!)
    ctx.lineWidth = 4.6
    ctx.beginPath()
    ctx.moveTo(-36, -8)
    ctx.lineTo(36, -8)
    ctx.moveTo(-24, 8)
    ctx.lineTo(24, 8)
    ctx.moveTo(0, -34)
    ctx.lineTo(0, 30)
    ctx.stroke()
    drawFourPointStar(ctx, 0, -8, 14, 4, 0)
    ctx.beginPath()
    ctx.arc(0, 40, 4.6, 0, Math.PI * 2)
    ctx.fill()
  } else if (kind === 'freckles') {
    // An irregular crescent of freckles with a softer edge than the line-art stamps.
    const dots: [number, number, number][] = [
      [-42, -8, 4.6], [-24, 14, 3.8], [-10, -18, 4.0], [10, 8, 4.4],
      [28, -14, 3.8], [44, 10, 4.5], [-34, 24, 3.4], [18, 26, 3.6],
      [-4, 20, 3.2], [36, -24, 3.4], [-18, -2, 3.6],
    ]
    ctx.fillStyle = inkSoft
    for (const [dx, dy, dr] of dots) {
      ctx.beginPath()
      ctx.arc(dx, dy, dr, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

export function createTattooAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = TATTOO_TILE * TATTOO_COLUMNS
  canvas.height = TATTOO_TILE * TATTOO_ROWS

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping

  return { canvas, texture }
}

/** Paint the motifs once. Position, scale, rotation and selection are shader uniforms. */
export function renderTattooAtlas(atlas: ReturnType<typeof createTattooAtlas>, tattoos: TattooStamp[]): void {
  const ctx = atlas.canvas.getContext('2d')!
  ctx.clearRect(0, 0, atlas.canvas.width, atlas.canvas.height)
  tattoos.slice(0, TATTOO_CAPACITY).forEach((stamp, index) => {
    const column = index % TATTOO_COLUMNS
    const row = TATTOO_ROWS - 1 - Math.floor(index / TATTOO_COLUMNS)
    ctx.save()
    ctx.translate((column + 0.5) * TATTOO_TILE, (row + 0.5) * TATTOO_TILE)
    drawUniversalMotif(ctx, stamp.kind, stamp.color)
    ctx.restore()
  })
  atlas.texture.needsUpdate = true
}
