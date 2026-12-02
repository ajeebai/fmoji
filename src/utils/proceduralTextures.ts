import * as THREE from 'three'

export interface PBRTextureSet {
  map?: THREE.CanvasTexture
  bumpMap?: THREE.CanvasTexture
  roughnessMap?: THREE.CanvasTexture
  specularMap?: THREE.CanvasTexture
}

function makeSeededRand(seedInit: number) {
  let s = seedInit
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.anisotropy = 8
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace
  }
  tex.needsUpdate = true
  return tex
}

export function createBandanaPrint(): PBRTextureSet {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 384
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#65182b'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const random = makeSeededRand(718)
  for (let i = 0; i < 36000; i++) {
    ctx.fillStyle = i % 2 ? '#ffd1b01a' : '#22060f35'
    ctx.fillRect(random() * 768, random() * 384, 1.8, 1.1)
  }
  for (let row = -1; row < 5; row++) {
    for (let col = -1; col < 9; col++) {
      const x = (col + (row % 2) * 0.5) * 101
      const y = row * 103 + 47
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate((col % 2 ? -1 : 1) * 0.48)
      ctx.strokeStyle = '#d9ab91'
      ctx.lineWidth = 2.4
      ctx.beginPath()
      ctx.moveTo(0, 26)
      ctx.bezierCurveTo(-35, 24, -29, -12, 0, -27)
      ctx.bezierCurveTo(-5, -7, 19, -5, 21, 8)
      ctx.bezierCurveTo(22, 20, 12, 28, 0, 26)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(2, 18)
      ctx.bezierCurveTo(-20, 12, -14, -3, -3, -13)
      ctx.bezierCurveTo(-4, 2, 12, 1, 12, 10)
      ctx.quadraticCurveTo(10, 18, 2, 18)
      ctx.stroke()
      ctx.fillStyle = '#ecd2aa'
      for (const [dx, dy] of [[0,10], [37,0], [-37,0], [32,28], [-32,-30]]) {
        ctx.beginPath()
        ctx.ellipse(dx, dy, 2.5, 4.6, 0.4, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }
  }
  const texture = finalizeTex(canvas, 1, 1, true)
  texture.flipY = false
  return { map: texture }
}

/**
 * Derives realistic micro-roughness & micro-specular maps directly from the project's
 * `/textures/micro_normal.jpg` so skin roughness and specular sparkles respond organically
 * to the exact micro-pore relief (editorial dewy materialism!).
 */
export function deriveSkinMicroMapsFromNormal(
  img: HTMLImageElement | HTMLCanvasElement | ImageBitmap
): { roughnessMap: THREE.CanvasTexture; specularMap: THREE.CanvasTexture } {
  const size = 512
  const srcCanvas = document.createElement('canvas')
  srcCanvas.width = size
  srcCanvas.height = size
  const sctx = srcCanvas.getContext('2d')!
  sctx.drawImage(img as CanvasImageSource, 0, 0, size, size)
  const src = sctx.getImageData(0, 0, size, size).data

  const rCanvas = document.createElement('canvas')
  rCanvas.width = size
  rCanvas.height = size
  const rctx = rCanvas.getContext('2d')!
  const rImg = rctx.createImageData(size, size)

  const spCanvas = document.createElement('canvas')
  spCanvas.width = size
  spCanvas.height = size
  const spctx = spCanvas.getContext('2d')!
  const spImg = spctx.createImageData(size, size)

  for (let i = 0; i < src.length; i += 4) {
    const nx = (src[i] - 128) / 128
    const ny = (src[i + 1] - 128) / 128
    // Steep pore wall / cavity slope magnitude
    const slope = Math.min(1, Math.hypot(nx, ny) * 2.15)
    // Micro-ridge sparkle bias: smooth crests catch crisp dewy specular; steep pore walls are velvety matte!
    const roughVal = Math.round(THREE.MathUtils.clamp((0.52 + slope * 0.44) * 255, 70, 250))
    const specVal = Math.round(
      THREE.MathUtils.clamp((1.0 - slope * 0.55 + (nx * 0.14 - ny * 0.14)) * 255, 80, 255)
    )

    rImg.data[i] = roughVal
    rImg.data[i + 1] = roughVal
    rImg.data[i + 2] = roughVal
    rImg.data[i + 3] = 255

    spImg.data[i] = specVal
    spImg.data[i + 1] = specVal
    spImg.data[i + 2] = specVal
    spImg.data[i + 3] = 255
  }

  rctx.putImageData(rImg, 0, 0)
  spctx.putImageData(spImg, 0, 0)

  return {
    roughnessMap: finalizeTex(rCanvas, 1, 1, false),
    specularMap: finalizeTex(spCanvas, 1, 1, false),
  }
}

/**
 * Swirling liquid mother-of-pearl / marbled agate inlay texture for Editorial Disc earrings
 * (inspired directly by the sculptural statement earring in the user's reference!).
 */
export function createMarblePearlTextures(): PBRTextureSet {
  const size = 512
  const cCanvas = document.createElement('canvas')
  cCanvas.width = size
  cCanvas.height = size
  const cctx = cCanvas.getContext('2d')!
  const cImg = cctx.createImageData(size, size)

  const bCanvas = document.createElement('canvas')
  bCanvas.width = size
  bCanvas.height = size
  const bctx = bCanvas.getContext('2d')!
  const bImg = bctx.createImageData(size, size)

  const rCanvas = document.createElement('canvas')
  rCanvas.width = size
  rCanvas.height = size
  const rctx = rCanvas.getContext('2d')!
  const rImg = rctx.createImageData(size, size)

  // Smooth deterministic trigonometric domain-warping (fast, organic liquid marble folds!)
  const fbmWarp = (x: number, y: number) => {
    let v = 0
    let amp = 0.5
    let fx = x
    let fy = y
    for (let o = 0; o < 4; o++) {
      v += amp * (Math.sin(fx * 1.7 + Math.cos(fy * 1.9)) * Math.cos(fy * 1.5 - Math.sin(fx * 1.3)))
      const nx = fx * 1.95 - fy * 0.45 + 1.3
      const ny = fy * 1.95 + fx * 0.45 + 2.1
      fx = nx
      fy = ny
      amp *= 0.52
    }
    return v
  }

  for (let y = 0; y < size; y++) {
    const ny = (y / size - 0.5) * 4.2
    for (let x = 0; x < size; x++) {
      const nx = (x / size - 0.5) * 4.2
      const qx = fbmWarp(nx + 0.4, ny - 0.3)
      const qy = fbmWarp(nx - 1.2, ny + 0.8)
      const w = fbmWarp(nx + qx * 2.4, ny + qy * 2.4)
      // Swirling concentric pearlescent veins
      const bands = 0.5 + 0.5 * Math.sin((nx * 1.1 + ny * 0.8 + w * 4.8) * 3.4)
      const fine = 0.5 + 0.5 * Math.sin((w * 9.5 + qx * 4.2) * 2.2)
      const pearl = bands * 0.72 + fine * 0.28

      // Subtle cool silver-pearl iridescent color palette matching editorial agate
      const r = Math.round(168 + pearl * 82 + qx * 12)
      const g = Math.round(172 + pearl * 80 + qy * 10)
      const b = Math.round(182 + pearl * 72 - qx * 10)

      const idx = (y * size + x) * 4
      cImg.data[idx] = THREE.MathUtils.clamp(r, 110, 255)
      cImg.data[idx + 1] = THREE.MathUtils.clamp(g, 114, 255)
      cImg.data[idx + 2] = THREE.MathUtils.clamp(b, 126, 255)
      cImg.data[idx + 3] = 255

      const bump = Math.round(105 + pearl * 140)
      bImg.data[idx] = bump
      bImg.data[idx + 1] = bump
      bImg.data[idx + 2] = bump
      bImg.data[idx + 3] = 255

      const rough = Math.round(28 + (1 - pearl) * 58)
      rImg.data[idx] = rough
      rImg.data[idx + 1] = rough
      rImg.data[idx + 2] = rough
      rImg.data[idx + 3] = 255
    }
  }

  cctx.putImageData(cImg, 0, 0)
  bctx.putImageData(bImg, 0, 0)
  rctx.putImageData(rImg, 0, 0)

  return {
    map: finalizeTex(cCanvas, 1, 1, true),
    bumpMap: finalizeTex(bCanvas, 1, 1, false),
    roughnessMap: finalizeTex(rCanvas, 1, 1, false),
  }
}

/** Fine wool fibers for the sculpted knit. The stitches themselves are mesh geometry. */
export function createWoolFiberTextures(): PBRTextureSet {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.createImageData(size, size)
  const rand = makeSeededRand(9012)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fiber = Math.sin((x * 0.74 + y * 0.21) * Math.PI)
      const tone = Math.round(242 + fiber * 3 + (rand() - 0.5) * 10)
      const offset = (y * size + x) * 4
      pixels.data.set([tone, tone, tone, 255], offset)
    }
  }
  ctx.putImageData(pixels, 0, 0)
  return {
    map: finalizeTex(canvas, 4, 4, true),
    bumpMap: finalizeTex(canvas, 4, 4, false),
  }
}

/**
 * Brushed & subtly hammered luxury metal grain for Gold Jewelry, Crown & Round Frames!
 */
export function createBrushedMetalTextures(): PBRTextureSet {
  const size = 256
  const bCanvas = document.createElement('canvas')
  bCanvas.width = size
  bCanvas.height = size
  const bctx = bCanvas.getContext('2d')!
  const bImg = bctx.createImageData(size, size)

  const rCanvas = document.createElement('canvas')
  rCanvas.width = size
  rCanvas.height = size
  const rctx = rCanvas.getContext('2d')!
  const rImg = rctx.createImageData(size, size)

  const rand = makeSeededRand(3371)
  const rowBias = new Float32Array(size)
  for (let y = 0; y < size; y++) {
    rowBias[y] = (rand() - 0.5) * 0.55
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const streak =
        rowBias[y] +
        Math.sin((x / size) * Math.PI * 4 + y * 0.08) * 0.18 +
        (rand() - 0.5) * 0.22
      const idx = (y * size + x) * 4
      const bVal = Math.round(THREE.MathUtils.clamp((0.5 + streak * 0.45) * 255, 20, 240))
      const rVal = Math.round(THREE.MathUtils.clamp((0.28 + Math.abs(streak) * 0.35) * 255, 25, 160))

      bImg.data[idx] = bVal
      bImg.data[idx + 1] = bVal
      bImg.data[idx + 2] = bVal
      bImg.data[idx + 3] = 255

      rImg.data[idx] = rVal
      rImg.data[idx + 1] = rVal
      rImg.data[idx + 2] = rVal
      rImg.data[idx + 3] = 255
    }
  }

  bctx.putImageData(bImg, 0, 0)
  rctx.putImageData(rImg, 0, 0)

  return {
    bumpMap: finalizeTex(bCanvas, 2, 2, false),
    roughnessMap: finalizeTex(rCanvas, 2, 2, false),
  }
}

/**
 * Mottled luxury tortoiseshell / marbled acetate texture for Wayfarer Shades!
 */
export function createAcetateTextures(): PBRTextureSet {
  const size = 256
  const cCanvas = document.createElement('canvas')
  cCanvas.width = size
  cCanvas.height = size
  const cctx = cCanvas.getContext('2d')!
  const cImg = cctx.createImageData(size, size)

  const rCanvas = document.createElement('canvas')
  rCanvas.width = size
  rCanvas.height = size
  const rctx = rCanvas.getContext('2d')!
  const rImg = rctx.createImageData(size, size)

  for (let y = 0; y < size; y++) {
    const ny = (y / size) * Math.PI * 2
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * Math.PI * 2
      const mottle =
        0.5 +
        0.3 * Math.sin(nx * 2 + Math.cos(ny * 3)) +
        0.2 * Math.cos(ny * 4 - Math.sin(nx * 3))
      const idx = (y * size + x) * 4
      // Warm luminous mottled sheen that works cleanly with dark Space Black OR colorful frames!
      const v = Math.round(165 + mottle * 90)
      cImg.data[idx] = Math.min(255, v + 14)
      cImg.data[idx + 1] = v
      cImg.data[idx + 2] = Math.max(120, v - 14)
      cImg.data[idx + 3] = 255

      const rv = Math.round(35 + (1 - mottle) * 45)
      rImg.data[idx] = rv
      rImg.data[idx + 1] = rv
      rImg.data[idx + 2] = rv
      rImg.data[idx + 3] = 255
    }
  }
  cctx.putImageData(cImg, 0, 0)
  rctx.putImageData(rImg, 0, 0)

  return {
    map: finalizeTex(cCanvas, 1.8, 1.8, true),
    roughnessMap: finalizeTex(rCanvas, 1.8, 1.8, false),
  }
}

/**
 * Woven acoustic fabric grain for upholstered accessory details.
 */
export function createAcousticMeshTextures(): PBRTextureSet {
  const size = 256
  const bCanvas = document.createElement('canvas')
  bCanvas.width = size
  bCanvas.height = size
  const bctx = bCanvas.getContext('2d')!
  const bImg = bctx.createImageData(size, size)

  const freq = 32
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * freq * Math.PI * 2
      const v = (y / size) * freq * Math.PI * 2
      const weave = 0.5 + 0.5 * Math.cos(u) * Math.cos(v)
      const val = Math.round(80 + weave * 175)
      const idx = (y * size + x) * 4
      bImg.data[idx] = val
      bImg.data[idx + 1] = val
      bImg.data[idx + 2] = val
      bImg.data[idx + 3] = 255
    }
  }
  bctx.putImageData(bImg, 0, 0)
  return { bumpMap: finalizeTex(bCanvas, 3, 3, false) }
}

/**
 * Authentic woven cotton bandage + micro-perforation breathing holes for Nose Band-Aid!
 */
export function createBandageTextures(): PBRTextureSet {
  const size = 256
  const cCanvas = document.createElement('canvas')
  cCanvas.width = size
  cCanvas.height = size
  const cctx = cCanvas.getContext('2d')!

  const bCanvas = document.createElement('canvas')
  bCanvas.width = size
  bCanvas.height = size
  const bctx = bCanvas.getContext('2d')!

  // Soft woven cotton base
  cctx.fillStyle = '#f2ede6'
  cctx.fillRect(0, 0, size, size)
  bctx.fillStyle = '#d4d4d4'
  bctx.fillRect(0, 0, size, size)

  // Fine cross-hatch cotton cloth weave
  cctx.strokeStyle = 'rgba(0,0,0,0.045)'
  bctx.strokeStyle = 'rgba(255,255,255,0.28)'
  cctx.lineWidth = 1
  bctx.lineWidth = 1
  for (let i = 0; i < size; i += 4) {
    cctx.beginPath()
    cctx.moveTo(i, 0)
    cctx.lineTo(i, size)
    cctx.stroke()
    cctx.beginPath()
    cctx.moveTo(0, i)
    cctx.lineTo(size, i)
    cctx.stroke()

    bctx.beginPath()
    bctx.moveTo(i, 0)
    bctx.lineTo(i, size)
    bctx.stroke()
    bctx.beginPath()
    bctx.moveTo(0, i)
    bctx.lineTo(size, i)
    bctx.stroke()
  }

  // Authentic micro-perforation holes on the left & right adhesive wings (leaving center gauze clean!)
  for (let row = 0; row < 5; row++) {
    const py = 46 + row * 41
    for (let col = 0; col < 10; col++) {
      const px = 22 + col * 23.5
      if (px > 92 && px < 164) continue // center gauze area stays solid!
      cctx.fillStyle = 'rgba(72, 48, 36, 0.28)'
      cctx.beginPath()
      cctx.arc(px, py, 3.6, 0, Math.PI * 2)
      cctx.fill()

      bctx.fillStyle = '#262626'
      bctx.beginPath()
      bctx.arc(px, py, 3.8, 0, Math.PI * 2)
      bctx.fill()
    }
  }

  return {
    map: finalizeTex(cCanvas, 1, 1, true),
    bumpMap: finalizeTex(bCanvas, 1, 1, false),
  }
}
