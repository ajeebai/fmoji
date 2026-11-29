import * as THREE from 'three'
import { MakeupStyle, TattooStamp, UniversalTattooKind } from '../types'

// Makeup and finish are painted on a planar projection with a transparent border.
export const TATTOO_CAPACITY = 6
const TATTOO_TILE = 128
const TATTOO_COLUMNS = 3
const TATTOO_ROWS = 2
const SIZE = 1024
const EYE_L_X = 656
const EYE_R_X = 368
const EYE_Y = 532
const NOSE_X = 512
const NOSE_Y = 562
const CHEEK_L_X = 748
const CHEEK_R_X = 276
const CHEEK_Y = 678
const MOUTH_X = 512
const MOUTH_Y = 804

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

function drawLipMask(
  ctx: CanvasRenderingContext2D,
  colorCss: string,
  blurPx = 8,
  scaleX = 1.0,
  scaleY = 1.0
) {
  ctx.save()
  ctx.filter = `blur(${blurPx}px)`
  ctx.fillStyle = colorCss
  ctx.beginPath()
  ctx.ellipse(MOUTH_X, MOUTH_Y - 6 * scaleY, 82 * scaleX, 20 * scaleY, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(MOUTH_X, MOUTH_Y + 18 * scaleY, 74 * scaleX, 24 * scaleY, 0, 0, Math.PI * 2)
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
    // Draggable organic cluster of cute cheek freckles + tiny star sparkles!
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
    ctx.fillStyle = ink
    drawFourPointStar(ctx, -6, -6, 15, 4.0, 0.15)
    drawFourPointStar(ctx, 28, 6, 10, 2.8, -0.2)
  }
}

export interface FaceArtMaps {
  colorCanvas: HTMLCanvasElement
  finishCanvas: HTMLCanvasElement
  tattooCanvas: HTMLCanvasElement
  colorTex: THREE.CanvasTexture
  finishTex: THREE.CanvasTexture
  tattooTex: THREE.CanvasTexture
}

export function createFaceArtMaps(): FaceArtMaps {
  const colorCanvas = document.createElement('canvas')
  colorCanvas.width = SIZE
  colorCanvas.height = SIZE

  const finishCanvas = document.createElement('canvas')
  finishCanvas.width = SIZE
  finishCanvas.height = SIZE

  const tattooCanvas = document.createElement('canvas')
  tattooCanvas.width = TATTOO_TILE * TATTOO_COLUMNS
  tattooCanvas.height = TATTOO_TILE * TATTOO_ROWS

  const colorTex = new THREE.CanvasTexture(colorCanvas)
  colorTex.colorSpace = THREE.SRGBColorSpace
  colorTex.anisotropy = 8
  colorTex.wrapS = THREE.ClampToEdgeWrapping
  colorTex.wrapT = THREE.ClampToEdgeWrapping

  const finishTex = new THREE.CanvasTexture(finishCanvas)
  finishTex.anisotropy = 8
  finishTex.wrapS = THREE.ClampToEdgeWrapping
  finishTex.wrapT = THREE.ClampToEdgeWrapping

  const tattooTex = new THREE.CanvasTexture(tattooCanvas)
  tattooTex.colorSpace = THREE.SRGBColorSpace
  tattooTex.anisotropy = 8
  tattooTex.wrapS = THREE.ClampToEdgeWrapping
  tattooTex.wrapT = THREE.ClampToEdgeWrapping

  return { colorCanvas, finishCanvas, tattooCanvas, colorTex, finishTex, tattooTex }
}

function drawEditionMakeup(ctx: CanvasRenderingContext2D, finish: CanvasRenderingContext2D, style: MakeupStyle, color: string) {
  const ink = hexToRgba(color, 0.92)
  if (style === 'ombréLip') {
    drawLipMask(ctx, hexToRgba(color, 0.42), 11, 0.99, 0.87)
    drawLipMask(ctx, ink, 9, 0.58, 0.62)
    drawLipMask(finish, 'rgb(232, 74, 0)', 10, 0.91, 0.72)
    return
  }
  if (style === 'watercolor' || style === 'sunburn') {
    const spread = style === 'sunburn'
    const patches = spread ? [[NOSE_X, NOSE_Y+58, 270, 42]] :
      [[CHEEK_L_X, CHEEK_Y-28, 92, 53], [CHEEK_R_X, CHEEK_Y-28, 92, 53]]
    ctx.save()
    ctx.filter = spread ? 'blur(24px)' : 'blur(19px)'
    ctx.fillStyle = hexToRgba(color, 0.66)
    for (const [x,y,rx,ry] of patches) {
      ctx.beginPath()
      ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2)
      ctx.fill()
    }
    ctx.restore()
    return
  }

  for (const side of [-1, 1]) {
    const ex = side > 0 ? EYE_L_X : EYE_R_X
    ctx.save()
    ctx.translate(ex, EYE_Y)
    ctx.scale(side, 1)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = ink
    ctx.fillStyle = ink
    if (style === 'graphicLiner') {
      ctx.fill(new Path2D('M -69 -29 Q 12 -83 104 -68 L 137 -102 L 113 -54 Q 37 -44 -69 -21 Z'))
    } else if (style === 'floatingCrease') {
      ctx.lineWidth = 8
      ctx.stroke(new Path2D('M -62 -71 Q 39 -129 113 -74 M 101 -52 L 131 -67'))
    } else if (style === 'sugarDots') {
      for (const [x,y,r] of [[50,76,7],[78,94,5],[111,70,8],[126,94,4],[94,124,4]]) {
        ctx.beginPath()
        ctx.arc(x,y,r,0,Math.PI*2)
        ctx.fill()
      }
    } else if (style === 'electricTears') {
      ctx.fill(new Path2D('M 45 58 L 82 61 L 56 106 L 74 105 L 32 161 L 42 113 L 24 113 Z'))
    } else if (style === 'innerGlow') {
      ctx.fillStyle = hexToRgba(color, 0.72)
      drawFourPointStar(ctx, -76, 34, 21, 6)
      drawFourPointStar(ctx, -56, 52, 11, 3)
    } else if (style === 'bottomLash') {
      ctx.lineWidth = 8
      ctx.stroke(new Path2D('M -34 48 Q 49 77 132 24 M 72 53 L 87 75 M 94 44 L 115 63 M 115 32 L 139 45'))
    } else if (style === 'chromeStripe') {
      ctx.lineWidth = 12
      ctx.stroke(new Path2D('M -4 -87 L 64 -112 L 126 -108'))
      ctx.lineWidth = 5
      ctx.stroke(new Path2D('M 47 63 L 95 50 L 129 25'))
    }
    ctx.restore()
  }
}

/**
 * Paints Makeup + Glossy Lips onto the planar front-face atlas.
 */
export function renderMakeupArt(
  maps: FaceArtMaps,
  opts: {
    makeup: MakeupStyle
    makeupColor: string
    lipGloss: number
  }
): void {
  const ctx = maps.colorCanvas.getContext('2d')!
  const fctx = maps.finishCanvas.getContext('2d')!

  ctx.clearRect(0, 0, SIZE, SIZE)
  fctx.fillStyle = '#000000'
  fctx.fillRect(0, 0, SIZE, SIZE)

  const { makeup, makeupColor, lipGloss } = opts

  if (lipGloss > 0.02) {
    const glossByte = Math.round(THREE.MathUtils.clamp(lipGloss * 255, 0, 255))
    drawLipMask(fctx, `rgb(${glossByte}, ${Math.round(glossByte * 0.25)}, 0)`, 14, 1.0, 1.0)
  }

  if (makeup === 'editorialWing') {
    for (const side of [-1, 1]) {
      const ex = side > 0 ? EYE_L_X : EYE_R_X
      ctx.save()
      ctx.filter = 'blur(14px)'
      const grad = ctx.createLinearGradient(ex - side * 55, EYE_Y, ex + side * 145, EYE_Y - 115)
      grad.addColorStop(0, hexToRgba(makeupColor, 0.28))
      grad.addColorStop(0.45, hexToRgba(makeupColor, 0.88))
      grad.addColorStop(1, hexToRgba(makeupColor, 0.0))
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.moveTo(ex - side * 62, EYE_Y - 12)
      ctx.quadraticCurveTo(ex + side * 12, EYE_Y - 68, ex + side * 142, EYE_Y - 112)
      ctx.quadraticCurveTo(ex + side * 105, EYE_Y - 22, ex + side * 56, EYE_Y + 18)
      ctx.quadraticCurveTo(ex - side * 10, EYE_Y - 6, ex - side * 62, EYE_Y - 12)
      ctx.closePath()
      ctx.fill()
      ctx.restore()

      ctx.save()
      ctx.filter = 'blur(5px)'
      ctx.strokeStyle = hexToRgba(makeupColor, 0.82)
      ctx.lineWidth = 11
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(ex - side * 48, EYE_Y - 28)
      ctx.quadraticCurveTo(ex + side * 20, EYE_Y - 58, ex + side * 116, EYE_Y - 94)
      ctx.stroke()
      ctx.restore()

      fctx.save()
      fctx.filter = 'blur(12px)'
      fctx.fillStyle = 'rgb(190, 210, 0)'
      fctx.beginPath()
      fctx.ellipse(ex + side * 42, EYE_Y - 46, 78, 34, -side * 0.45, 0, Math.PI * 2)
      fctx.fill()
      fctx.restore()
    }
    drawLipMask(ctx, hexToRgba(makeupColor, 0.34), 14, 0.96, 0.94)
    drawLipMask(fctx, 'rgb(230, 60, 0)', 12, 1.0, 1.0)
  } else if (makeup === 'softGlam') {
    for (const side of [-1, 1]) {
      const ex = side > 0 ? EYE_L_X : EYE_R_X
      ctx.save()
      ctx.filter = 'blur(22px)'
      ctx.fillStyle = hexToRgba(makeupColor, 0.56)
      ctx.beginPath()
      ctx.ellipse(ex + side * 18, EYE_Y - 38, 92, 46, -side * 0.18, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()

      fctx.save()
      fctx.filter = 'blur(24px)'
      fctx.fillStyle = 'rgb(200, 145, 0)'
      fctx.beginPath()
      fctx.ellipse(side > 0 ? CHEEK_L_X : CHEEK_R_X, CHEEK_Y - 38, 72, 34, -side * 0.25, 0, Math.PI * 2)
      fctx.fill()
      fctx.restore()
    }
    fctx.save()
    fctx.filter = 'blur(16px)'
    fctx.fillStyle = 'rgb(235, 175, 0)'
    fctx.beginPath()
    fctx.arc(NOSE_X, NOSE_Y + 20, 34, 0, Math.PI * 2)
    fctx.fill()
    fctx.restore()

    drawLipMask(ctx, hexToRgba(makeupColor, 0.48), 12, 0.96, 0.95)
    drawLipMask(fctx, 'rgb(220, 50, 0)', 12, 1.0, 1.0)
  } else if (makeup === 'dollBlush') {
    ctx.save()
    ctx.filter = 'blur(34px)'
    ctx.fillStyle = hexToRgba(makeupColor, 0.62)
    ctx.beginPath()
    ctx.ellipse(NOSE_X, NOSE_Y + 62, 275, 68, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    drawLipMask(ctx, hexToRgba(makeupColor, 0.68), 15, 0.78, 0.85)
    drawLipMask(fctx, 'rgb(245, 70, 0)', 12, 0.95, 0.95)
  } else if (makeup === 'glossyGoth') {
    for (const side of [-1, 1]) {
      const ex = side > 0 ? EYE_L_X : EYE_R_X
      ctx.save()
      ctx.filter = 'blur(16px)'
      ctx.fillStyle = 'rgba(14, 10, 20, 0.76)'
      ctx.beginPath()
      ctx.ellipse(ex + side * 24, EYE_Y - 22, 96, 48, -side * 0.25, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()

      ctx.save()
      ctx.filter = 'blur(3px)'
      ctx.strokeStyle = 'rgba(8, 6, 12, 0.94)'
      ctx.lineWidth = 10
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(ex - side * 56, EYE_Y - 30)
      ctx.quadraticCurveTo(ex + side * 30, EYE_Y - 56, ex + side * 124, EYE_Y - 82)
      ctx.stroke()
      ctx.restore()
    }
    drawLipMask(ctx, hexToRgba(makeupColor === '#ff375f' ? '#2c0a18' : makeupColor, 0.82), 10, 0.96, 0.96)
    drawLipMask(fctx, 'rgb(255, 95, 0)', 10, 1.0, 1.0)
  } else if (makeup === 'cyberChrome') {
    for (const side of [-1, 1]) {
      const ex = side > 0 ? EYE_L_X : EYE_R_X
      ctx.save()
      ctx.filter = 'blur(2.5px)'
      ctx.strokeStyle = hexToRgba(makeupColor, 0.92)
      ctx.lineWidth = 10
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(ex - side * 52, EYE_Y - 56)
      ctx.quadraticCurveTo(ex + side * 28, EYE_Y - 86, ex + side * 130, EYE_Y - 102)
      ctx.stroke()

      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.moveTo(ex + side * 12, EYE_Y + 46)
      ctx.quadraticCurveTo(ex + side * 72, EYE_Y + 34, ex + side * 124, EYE_Y + 2)
      ctx.stroke()
      ctx.restore()

      fctx.save()
      fctx.filter = 'blur(8px)'
      fctx.fillStyle = 'rgb(245, 255, 0)'
      fctx.beginPath()
      fctx.ellipse(ex + side * 40, EYE_Y - 40, 100, 68, -side * 0.2, 0, Math.PI * 2)
      fctx.fill()
      fctx.restore()
    }
    drawLipMask(ctx, hexToRgba(makeupColor, 0.42), 12, 0.95, 0.95)
    drawLipMask(fctx, 'rgb(255, 210, 0)', 12, 1.0, 1.0)
  } else if (makeup !== 'none') {
    drawEditionMakeup(ctx, fctx, makeup, makeupColor)
  }

  // Enforce clean 16px transparent margin so edge clamping can NEVER smear pixels!
  ctx.clearRect(0, 0, SIZE, 16)
  ctx.clearRect(0, SIZE - 16, SIZE, 16)
  ctx.clearRect(0, 0, 16, SIZE)
  ctx.clearRect(SIZE - 16, 0, 16, SIZE)

  maps.colorTex.needsUpdate = true
  maps.finishTex.needsUpdate = true
}

/** Paint the motifs once. Position, scale, rotation and selection are shader uniforms. */
export function renderTattooAtlas(maps: FaceArtMaps, tattoos: TattooStamp[]): void {
  const ctx = maps.tattooCanvas.getContext('2d')!
  ctx.clearRect(0, 0, maps.tattooCanvas.width, maps.tattooCanvas.height)
  tattoos.slice(0, TATTOO_CAPACITY).forEach((stamp, index) => {
    const column = index % TATTOO_COLUMNS
    const row = TATTOO_ROWS - 1 - Math.floor(index / TATTOO_COLUMNS)
    ctx.save()
    ctx.translate((column + 0.5) * TATTOO_TILE, (row + 0.5) * TATTOO_TILE)
    drawUniversalMotif(ctx, stamp.kind, stamp.color)
    ctx.restore()
  })
  maps.tattooTex.needsUpdate = true
}
