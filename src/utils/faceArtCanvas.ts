import * as THREE from 'three'
import { FaceTattooType, MakeupStyle } from '../types'

/**
 * Exact front-face basis-space coordinate projection matching our v10 Chibi Head landmarks:
 *   u = clamp(pos.x / 1.50 + 0.5, 0, 1)
 *   v = clamp((pos.y + 0.92) / 1.50, 0, 1)  -> canvasY = (1 - v) * 1024
 *
 * Calibrated v10 landmarks on 1024×1024 canvas:
 *   EyeL  : (656, 532)   EyeR  : (368, 532)
 *   Nose  : (512, 547)
 *   CheekL: (770, 710)   CheekR: (254, 710)
 *   Mouth : (512, 813)
 */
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
  ctx.moveTo(0, s * 0.45)
  ctx.bezierCurveTo(s * 0.85, -s * 0.1, s * 0.9, -s * 0.85, s * 0.36, -s * 0.85)
  ctx.bezierCurveTo(s * 0.12, -s * 0.85, 0, -s * 0.55, 0, -s * 0.42)
  ctx.bezierCurveTo(0, -s * 0.55, -s * 0.12, -s * 0.85, -s * 0.36, -s * 0.85)
  ctx.bezierCurveTo(-s * 0.9, -s * 0.85, -s * 0.85, -s * 0.1, 0, s * 0.45)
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
  // Tight anatomical vermilion Cupid's bow + plump lower lip cushion (stays strictly on lips!)
  ctx.beginPath()
  ctx.ellipse(MOUTH_X, MOUTH_Y - 6 * scaleY, 82 * scaleX, 20 * scaleY, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(MOUTH_X, MOUTH_Y + 18 * scaleY, 74 * scaleX, 24 * scaleY, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

export interface FaceArtMaps {
  colorCanvas: HTMLCanvasElement
  finishCanvas: HTMLCanvasElement
  colorTex: THREE.CanvasTexture
  finishTex: THREE.CanvasTexture
}

export function createFaceArtMaps(): FaceArtMaps {
  const colorCanvas = document.createElement('canvas')
  colorCanvas.width = SIZE
  colorCanvas.height = SIZE

  const finishCanvas = document.createElement('canvas')
  finishCanvas.width = SIZE
  finishCanvas.height = SIZE

  const colorTex = new THREE.CanvasTexture(colorCanvas)
  colorTex.colorSpace = THREE.SRGBColorSpace
  colorTex.anisotropy = 8

  const finishTex = new THREE.CanvasTexture(finishCanvas)
  finishTex.anisotropy = 8

  return { colorCanvas, finishCanvas, colorTex, finishTex }
}

/**
 * Paints real-time 1024×1024 Editorial Makeup + Glossy Lips + Crisp Face Tattoos!
 * - colorTex (RGBA): pigmented overlay blended cleanly onto ANY skin tone
 * - finishTex (RG):
 *     R = glossy/wet smoothness override (1.0 = wet vinyl glass shine on lips & shimmer highlights!)
 *     G = metallic/iridescent pearl sparkle boost (for editorial eyeshadow & chrome liner!)
 */
export function renderFaceArt(
  maps: FaceArtMaps,
  opts: {
    makeup: MakeupStyle
    makeupColor: string
    lipGloss: number // 0..1 wet editorial glass-lip shine!
    tattoo: FaceTattooType
    tattooColor: string
  }
): void {
  const ctx = maps.colorCanvas.getContext('2d')!
  const fctx = maps.finishCanvas.getContext('2d')!

  ctx.clearRect(0, 0, SIZE, SIZE)
  // Finish channel defaults to 0 (no roughness override, no shimmer)
  fctx.fillStyle = '#000000'
  fctx.fillRect(0, 0, SIZE, SIZE)

  const { makeup, makeupColor, lipGloss, tattoo, tattooColor } = opts

  // 1. EDITORIAL WET LIP GLOSS (works standalone OR layered over any makeup, just like the reference!)
  if (lipGloss > 0.02) {
    const glossByte = Math.round(THREE.MathUtils.clamp(lipGloss * 255, 0, 255))
    drawLipMask(fctx, `rgb(${glossByte}, ${Math.round(glossByte * 0.25)}, 0)`, 14, 1.0, 1.0)
  }

  // 2. MAKEUP STYLES
  if (makeup === 'editorialWing') {
    // Directly inspired by the user's reference photo: bold feathered graphic swept-up coral/red wings!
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

      // Crisp inner lash accent + glowing pearl shimmer on lid!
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

      // Shimmer / metallic sheen mask on the editorial wing!
      fctx.save()
      fctx.filter = 'blur(12px)'
      fctx.fillStyle = 'rgb(190, 210, 0)'
      fctx.beginPath()
      fctx.ellipse(ex + side * 42, EYE_Y - 46, 78, 34, -side * 0.45, 0, Math.PI * 2)
      fctx.fill()
      fctx.restore()
    }
    // Sheer juicy tinted lip wash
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

      // Dewy cheekbone & brow-bone highlighter glow
      fctx.save()
      fctx.filter = 'blur(24px)'
      fctx.fillStyle = 'rgb(200, 145, 0)'
      fctx.beginPath()
      fctx.ellipse(side > 0 ? CHEEK_L_X : CHEEK_R_X, CHEEK_Y - 38, 72, 34, -side * 0.25, 0, Math.PI * 2)
      fctx.fill()
      fctx.restore()
    }
    // Luminous nose-tip highlight dot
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
    // High-fashion kawaii Igari blush sweeping right across nose bridge & apple cheeks!
    ctx.save()
    ctx.filter = 'blur(34px)'
    ctx.fillStyle = hexToRgba(makeupColor, 0.62)
    ctx.beginPath()
    ctx.ellipse(NOSE_X, NOSE_Y + 62, 275, 68, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    // Soft glowing bitten-heart lip tint
    drawLipMask(ctx, hexToRgba(makeupColor, 0.68), 15, 0.78, 0.85)
    drawLipMask(fctx, 'rgb(245, 70, 0)', 12, 0.95, 0.95)
  } else if (makeup === 'glossyGoth') {
    for (const side of [-1, 1]) {
      const ex = side > 0 ? EYE_L_X : EYE_R_X
      // Smokey dark winged liner halo
      ctx.save()
      ctx.filter = 'blur(16px)'
      ctx.fillStyle = 'rgba(14, 10, 20, 0.76)'
      ctx.beginPath()
      ctx.ellipse(ex + side * 24, EYE_Y - 22, 96, 48, -side * 0.25, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()

      // Sharp graphic black liquid wing flick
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
    // Deep ultra-glossy berry-obsidian vinyl lips
    drawLipMask(ctx, hexToRgba(makeupColor === '#ff375f' ? '#2c0a18' : makeupColor, 0.82), 10, 0.96, 0.96)
    drawLipMask(fctx, 'rgb(255, 95, 0)', 10, 1.0, 1.0)
  } else if (makeup === 'cyberChrome') {
    for (const side of [-1, 1]) {
      const ex = side > 0 ? EYE_L_X : EYE_R_X
      // Futuristic graphic metallic twin-stripe wing!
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

      // High metallic chrome sheen on graphic liner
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
  }

  // 3. FACE TATTOOS (crisp, editorial, surface-conformal ink!)
  if (tattoo !== 'none') {
    const ink = hexToRgba(tattooColor, 0.88)
    const inkSoft = hexToRgba(tattooColor, 0.58)
    ctx.save()
    ctx.fillStyle = ink
    ctx.strokeStyle = ink
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    if (tattoo === 'starFreckles') {
      // Cute organic freckles dusted across nose bridge & cheeks + tiny crisp 4-point star sparkles!
      const dots: [number, number, number][] = [
        [478, 598, 4.5], [502, 588, 3.8], [526, 602, 4.2], [548, 592, 3.6],
        [432, 622, 4.0], [452, 646, 3.5], [390, 636, 4.6], [352, 654, 4.2],
        [328, 632, 3.5], [308, 668, 4.4], [282, 648, 3.8],
        [592, 622, 4.0], [572, 646, 3.5], [634, 636, 4.6], [672, 654, 4.2],
        [696, 632, 3.5], [716, 668, 4.4], [742, 648, 3.8],
      ]
      ctx.fillStyle = inkSoft
      for (const [dx, dy, dr] of dots) {
        ctx.beginPath()
        ctx.arc(dx, dy, dr, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = ink
      drawFourPointStar(ctx, 718, 628, 18, 5, 0.15)
      drawFourPointStar(ctx, 756, 668, 11, 3.2, -0.2)
      drawFourPointStar(ctx, 306, 628, 18, 5, -0.15)
      drawFourPointStar(ctx, 268, 668, 11, 3.2, 0.2)
      drawFourPointStar(ctx, 512, 578, 12, 3.5, 0)
    } else if (tattoo === 'cyberSigil') {
      // High-fashion Y2K sharp calligraphic cybersigilism filigree sweeping gracefully under eyes & temples!
      ctx.lineWidth = 5.5
      for (const side of [-1, 1]) {
        const sx = (dx: number) => NOSE_X + side * dx
        // Sweeping thorny primary arc beneath eye out toward temple
        ctx.beginPath()
        ctx.moveTo(sx(86), 606)
        ctx.bezierCurveTo(sx(156), 638, sx(238), 618, sx(292), 548)
        ctx.stroke()

        // Secondary sharp crossed wing barb
        ctx.lineWidth = 4.2
        ctx.beginPath()
        ctx.moveTo(sx(148), 602)
        ctx.quadraticCurveTo(sx(202), 656, sx(264), 662)
        ctx.stroke()

        // Upper temple wispy spike
        ctx.lineWidth = 3.8
        ctx.beginPath()
        ctx.moveTo(sx(226), 542)
        ctx.quadraticCurveTo(sx(264), 488, sx(286), 432)
        ctx.stroke()

        // Tiny four-point sigil anchor star
        drawFourPointStar(ctx, sx(196), 626, 15, 3.8, side * 0.25)
      }
      // Delicate central third-eye cybersigil diamond on forehead!
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(NOSE_X, 344)
      ctx.quadraticCurveTo(NOSE_X + 24, 396, NOSE_X, 444)
      ctx.quadraticCurveTo(NOSE_X - 24, 396, NOSE_X, 344)
      ctx.stroke()
      drawFourPointStar(ctx, NOSE_X, 394, 16, 4, 0)
    } else if (tattoo === 'cheekHearts') {
      for (const side of [-1, 1]) {
        const cx = side > 0 ? CHEEK_L_X - 26 : CHEEK_R_X + 26
        drawMiniHeart(ctx, cx, 646, 26, side * 0.14)
        drawMiniHeart(ctx, cx + side * 34, 676, 14, -side * 0.2)
        ctx.beginPath()
        ctx.arc(cx - side * 26, 622, 4.5, 0, Math.PI * 2)
        ctx.fill()
      }
    } else if (tattoo === 'teardrop') {
      // Editorial gothic micro-teardrops + fine under-eye spike dots!
      for (const side of [-1, 1]) {
        const ex = side > 0 ? EYE_L_X : EYE_R_X
        // Crisp tiny dot directly beneath iris center
        ctx.beginPath()
        ctx.arc(ex, EYE_Y + 78, 6.5, 0, Math.PI * 2)
        ctx.fill()
        // Outer tear drop on left cheek
        if (side > 0) {
          ctx.beginPath()
          ctx.moveTo(ex + 54, EYE_Y + 62)
          ctx.bezierCurveTo(ex + 74, EYE_Y + 98, ex + 68, EYE_Y + 124, ex + 54, EYE_Y + 124)
          ctx.bezierCurveTo(ex + 40, EYE_Y + 124, ex + 34, EYE_Y + 98, ex + 54, EYE_Y + 62)
          ctx.closePath()
          ctx.fill()
        } else {
          // Tiny cross under opposite outer eye
          ctx.lineWidth = 4.5
          ctx.beginPath()
          ctx.moveTo(ex - 52, EYE_Y + 72)
          ctx.lineTo(ex - 52, EYE_Y + 114)
          ctx.moveTo(ex - 68, EYE_Y + 86)
          ctx.lineTo(ex - 36, EYE_Y + 86)
          ctx.stroke()
        }
      }
    } else if (tattoo === 'lightning') {
      // Bold anime/streetwear lightning bolt on left cheek + twin micro-crosses on right!
      ctx.beginPath()
      ctx.moveTo(718, 594)
      ctx.lineTo(682, 654)
      ctx.lineTo(714, 654)
      ctx.lineTo(676, 726)
      ctx.lineTo(748, 644)
      ctx.lineTo(714, 644)
      ctx.lineTo(748, 594)
      ctx.closePath()
      ctx.fill()

      // Clean graphic X marks on opposite cheek
      ctx.lineWidth = 5.5
      for (const [cx, cy, s] of [
        [296, 636, 13],
        [332, 668, 9],
      ]) {
        ctx.beginPath()
        ctx.moveTo(cx - s, cy - s)
        ctx.lineTo(cx + s, cy + s)
        ctx.moveTo(cx + s, cy - s)
        ctx.lineTo(cx - s, cy + s)
        ctx.stroke()
      }
    } else if (tattoo === 'tribalLines') {
      // Minimalist symmetric editorial runic lines (nose bridge, cheekbones, vertical chin!)
      ctx.lineWidth = 5.5
      // Vertical chin line + dot
      ctx.beginPath()
      ctx.moveTo(NOSE_X, 856)
      ctx.lineTo(NOSE_X, 924)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(NOSE_X, 942, 5.5, 0, Math.PI * 2)
      ctx.fill()

      // Fine horizontal nose-bridge bar
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.moveTo(NOSE_X - 42, NOSE_Y - 12)
      ctx.lineTo(NOSE_X + 42, NOSE_Y - 12)
      ctx.stroke()

      // Symmetric twin angled cheek slashes
      for (const side of [-1, 1]) {
        const sx = (dx: number) => NOSE_X + side * dx
        ctx.beginPath()
        ctx.moveTo(sx(168), 638)
        ctx.lineTo(sx(242), 620)
        ctx.stroke()
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.moveTo(sx(186), 664)
        ctx.lineTo(sx(248), 648)
        ctx.stroke()
        ctx.lineWidth = 5
      }
    }

    ctx.restore()
  }

  maps.colorTex.needsUpdate = true
  maps.finishTex.needsUpdate = true
}
