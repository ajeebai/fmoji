import { studioBackdrop } from './color'

/**
 * Trims a transparent render and traces its solid silhouette in white.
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
  const pad = outlinePx + 8

  const maskCanvas = document.createElement('canvas')
  maskCanvas.width = w
  maskCanvas.height = h
  const mctx = maskCanvas.getContext('2d', { willReadFrequently: true })!
  mctx.drawImage(img, 0, 0)
  const mask = mctx.getImageData(0, 0, w, h)
  let left = w, top = h, right = -1, bottom = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x)
      const alpha = mask.data[i + 3]
      if (alpha > 4) {
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x)
        bottom = Math.max(bottom, y)
      }
      mask.data[i] = mask.data[i + 1] = mask.data[i + 2] = 255
      mask.data[i + 3] = (alpha - 116) * 2.4
    }
  }
  if (right < left) return transparentPngUrl
  mctx.putImageData(mask, 0, 0)

  const cropW = right - left + 1
  const cropH = bottom - top + 1
  const outCanvas = document.createElement('canvas')
  outCanvas.width = cropW + pad * 2
  outCanvas.height = cropH + pad * 2
  const octx = outCanvas.getContext('2d')!

  octx.drawImage(maskCanvas, pad - left, pad - top)
  for (const [radius, steps] of [[0.33, 20], [0.66, 36], [1, 56]]) {
    for (let i = 0; i < steps; i++) {
      const angle = i / steps * Math.PI * 2
      const x = pad - left + radius * outlinePx * Math.cos(angle)
      const y = pad - top + radius * outlinePx * Math.sin(angle)
      octx.drawImage(maskCanvas, x, y)
    }
  }
  octx.drawImage(img, pad - left, pad - top)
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
