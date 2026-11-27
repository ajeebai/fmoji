import { SavedLook } from '../types'

const STORAGE_KEY = 'fetumoji_saved_looks_v1'

export function loadSavedLooks(): SavedLook[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function persistSavedLooks(looks: SavedLook[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(looks.slice(0, 6)))
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

/**
 * Wraps a transparent PNG data URL in a crisp Apple iMessage / vinyl die-cut
 * white sticker outline + soft studio drop shadow.
 */
export async function applyDieCutStickerOutline(
  transparentPngUrl: string,
  outlinePx = 18
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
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
        lctx.drawImage(maskCanvas, pad + Math.cos(a) * (outlinePx * 0.5), pad + Math.sin(a) * (outlinePx * 0.5))
      }

      // Step 3: Draw outline with subtle soft sticker elevation shadow, then crisp character on top!
      octx.save()
      octx.shadowColor = 'rgba(0, 0, 0, 0.22)'
      octx.shadowBlur = Math.max(12, outlinePx * 1.1)
      octx.shadowOffsetY = Math.max(4, outlinePx * 0.35)
      octx.drawImage(outlineLayer, 0, 0)
      octx.restore()

      octx.drawImage(img, pad, pad)
      resolve(outCanvas.toDataURL('image/png'))
    }
    img.onerror = () => resolve(transparentPngUrl)
    img.src = transparentPngUrl
  })
}

export function triggerDownload(url: string, filename: string): void {
  const link = document.createElement('a')
  link.download = filename
  link.href = url
  link.click()
}
