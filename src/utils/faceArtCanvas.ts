import * as THREE from 'three'
import { MakeupStyle, TattooStamp, UniversalTattooKind } from '../types'

/**
 * 1) MAKEUP & LIP GLOSS ATLAS (planar front-face basis projection with safe transparent border):
 *    u = pos.x / 1.50 + 0.5
 *    v = (pos.y + 0.92) / 1.50  -> canvasY = (1 - v) * 1024
 *
 * 2) UNIVERSAL DRAGGABLE TATTOO ATLAS (seamless cylindrical/spherical surface projection!):
 *    theta = atan2(pos.x, max(0.02, pos.z))
 *    u = theta / 2.50 + 0.5     (wraps smoothly from right temple/cheek -> nose -> left cheek/temple!)
 *    v = (pos.y + 0.92) / 1.84  (covers chin -> lips -> cheeks -> eyes -> forehead cleanly!)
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

/** Exact inverse projection matching our GLSL cylindrical basis-space tattoo shader */
export function localPointToSurfaceUV(p: THREE.Vector3): { u: number; v: number } {
  const theta = Math.atan2(p.x, Math.max(0.02, p.z))
  const u = THREE.MathUtils.clamp(theta / 2.5 + 0.5, 0.08, 0.92)
  const v = THREE.MathUtils.clamp((p.y + 0.92) / 1.84, 0.08, 0.90)
  return { u, v }
}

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

/** Draws any of our 9 universal draggable tattoo motifs centered at (0, 0) at base radius ~44px */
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
  tattooCanvas.width = SIZE
  tattooCanvas.height = SIZE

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
  }

  // Enforce clean 16px transparent margin so edge clamping can NEVER smear pixels!
  ctx.clearRect(0, 0, SIZE, 16)
  ctx.clearRect(0, SIZE - 16, SIZE, 16)
  ctx.clearRect(0, 0, 16, SIZE)
  ctx.clearRect(SIZE - 16, 0, 16, SIZE)

  maps.colorTex.needsUpdate = true
  maps.finishTex.needsUpdate = true
}

/**
 * Paints ALL draggable surface-conformal Universal Tattoos onto the 1024×1024 cylindrical atlas!
 * Supports live 60fps frictional drag override + subtle surface-conformal selection halo.
 */
export function renderTattooAtlas(
  maps: FaceArtMaps,
  tattoos: TattooStamp[],
  opts?: {
    activeId?: string | null
    hoveredId?: string | null
    showGizmo?: boolean
    dragOverride?: { id: string; u: number; v: number } | null
  }
): void {
  const ctx = maps.tattooCanvas.getContext('2d')!
  ctx.clearRect(0, 0, SIZE, SIZE)

  if (tattoos.length === 0) {
    maps.tattooTex.needsUpdate = true
    return
  }

  const activeId = opts?.activeId ?? null
  const hoveredId = opts?.hoveredId ?? null
  const showGizmo = Boolean(opts?.showGizmo)
  const dragOverride = opts?.dragOverride ?? null

  for (const stamp of tattoos) {
    const u = dragOverride && dragOverride.id === stamp.id ? dragOverride.u : stamp.u
    const v = dragOverride && dragOverride.id === stamp.id ? dragOverride.v : stamp.v
    const isHighlight = showGizmo && (stamp.id === activeId || stamp.id === hoveredId)

    const drawInstance = (iu: number, iv: number, flipX: boolean) => {
      const cx = iu * SIZE
      const cy = (1 - iv) * SIZE
      const rad = (stamp.rotation * Math.PI) / 180

      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(flipX ? -rad : rad)
      ctx.scale(stamp.size * (flipX ? -1 : 1), stamp.size)
      drawUniversalMotif(ctx, stamp.kind, stamp.color)
      ctx.restore()

      // Subtle conformal drag-handle ring right on the 3D skin (ONLY while hovering/editing in Tattoos tab!)
      if (isHighlight && !flipX) {
        ctx.save()
        ctx.translate(cx, cy)
        const ringR = Math.max(38, 48 * stamp.size)
        ctx.strokeStyle =
          dragOverride?.id === stamp.id
            ? 'rgba(0, 122, 255, 0.85)'
            : 'rgba(0, 122, 255, 0.45)'
        ctx.lineWidth = dragOverride?.id === stamp.id ? 4.5 : 3
        ctx.setLineDash([10, 8])
        ctx.beginPath()
        ctx.arc(0, 0, ringR, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
    }

    drawInstance(u, v, false)
    if (stamp.mirrored && Math.abs(u - 0.5) > 0.025) {
      drawInstance(1 - u, v, true)
    }
  }

  // Enforce clean 14px transparent edge border (prevents any texture-edge clamp artifacts!)
  ctx.clearRect(0, 0, SIZE, 14)
  ctx.clearRect(0, SIZE - 14, SIZE, 14)
  ctx.clearRect(0, 0, 14, SIZE)
  ctx.clearRect(SIZE - 14, 0, 14, SIZE)

  maps.tattooTex.needsUpdate = true
}
