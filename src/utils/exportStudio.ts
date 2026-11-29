import { studioBackdrop } from './color'

/**
 * Wraps a transparent PNG data URL in a crisp Apple iMessage / vinyl die-cut
 * white sticker outline + soft studio drop shadow.
 */
export async function applyDieCutStickerOutline(
  transparentPngUrl: string,
  outlinePx = 18
): Promise<string> {
  const img = new Image()
  img.src = transparentPngUrl
  await img.decode()
  const w = img.width
  const h = img.height
  const pad = outlinePx * 2 + 12

  // Step 1: Build crisp solid-white silhouette of the character
  const maskCanvas = document.createElement('canvas')
  maskCanvas.width = w
  maskCanvas.height = h
  const mctx = maskCanvas.getContext('2d')!
  mctx.drawImage(img, 0, 0)
  mctx.globalCompositeOperation = 'source-in'
  mctx.fillStyle = '#ffffff'
  mctx.fillRect(0, 0, w, h)

  // Step 2: Dilate the white silhouette radially onto an intermediate outline layer
  const outCanvas = document.createElement('canvas')
  outCanvas.width = w + pad * 2
  outCanvas.height = h + pad * 2
  const octx = outCanvas.getContext('2d')!

  const outlineLayer = document.createElement('canvas')
  outlineLayer.width = outCanvas.width
  outlineLayer.height = outCanvas.height
  const lctx = outlineLayer.getContext('2d')!

  const steps = 28
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2
    const ox = Math.cos(a) * outlinePx
    const oy = Math.sin(a) * outlinePx
    lctx.drawImage(maskCanvas, pad + ox, pad + oy)
  }
  // Mid-ring fill ensures solid gapless stroke even on thin gold hoops or crown tips
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    lctx.drawImage(
      maskCanvas,
      pad + Math.cos(a) * (outlinePx * 0.5),
      pad + Math.sin(a) * (outlinePx * 0.5)
    )
  }

  // Step 3: Draw outline with subtle soft sticker elevation shadow, then crisp character on top!
  octx.save()
  octx.shadowColor = 'rgba(0, 0, 0, 0.22)'
  octx.shadowBlur = Math.max(12, outlinePx * 1.1)
  octx.shadowOffsetY = Math.max(4, outlinePx * 0.35)
  octx.drawImage(outlineLayer, 0, 0)
  octx.restore()

  octx.drawImage(img, pad, pad)
  return outCanvas.toDataURL('image/png')
}

export function triggerDownload(url: string, filename: string): void {
  const link = document.createElement('a')
  link.download = filename
  link.href = url
  link.click()
}
export function cropProfilePicture(source: HTMLCanvasElement, circle: HTMLElement, color: string) {
  const stage = source.getBoundingClientRect()
  const crop = circle.getBoundingClientRect()
  if (!stage.width || !stage.height || !crop.width || !crop.height) return null

  const output = document.createElement('canvas')
  output.width = output.height = 1080
  const ctx = output.getContext('2d')
  if (!ctx) return null

  const x = crop.left - stage.left
  const y = crop.top - stage.top
  const scale = output.width / crop.width
  const backdrop = studioBackdrop(color)
  const cx = stage.width * backdrop.x
  const cy = stage.height * backdrop.y
  const radius = Math.hypot(Math.max(cx, stage.width - cx), Math.max(cy, stage.height - cy))
  const gradient = ctx.createRadialGradient(
    (cx - x) * scale, (cy - y) * scale, 0,
    (cx - x) * scale, (cy - y) * scale, radius * scale
  )
  for (const [offset, value] of backdrop.stops) gradient.addColorStop(offset, value)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, output.width, output.height)

  const pixelX = source.width / stage.width
  const pixelY = source.height / stage.height
  ctx.drawImage(source, x * pixelX, y * pixelY, crop.width * pixelX, crop.height * pixelY,
    0, 0, output.width, output.height)
  return output.toDataURL('image/png')
}
