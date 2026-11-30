import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { EAR_TRUMPET, EARBUDS, EYEWEAR, FACE_DETAILS, HEADWEAR, JEWELRY } from '../wardrobeCatalog'

type CatalogItem = { id: string; product?: readonly string[] }
const groups: [string, readonly CatalogItem[]][] = [
  ['headwear', HEADWEAR], ['eyewear', EYEWEAR], ['jewelry', [EARBUDS, ...JEWELRY]], ['detail', FACE_DETAILS],
  ['accessory', [EAR_TRUMPET]],
]
const products = groups.flatMap(([category, items]) => items.flatMap((item) =>
  item.product ? [{ key: `${category}-${item.id}`, names: item.product }] : [],
))

// Keep the catalog readable when several pieces share a colorable live material.
const catalogColors: Record<string, Record<string, string>> = {
  'headwear-beanie': { AccBeanieMat: '#e3a52b', AccBeanieBinding: '#b8791e' },
  'headwear-crown': { AccHeadPrimary: '#d2973c' },
  'headwear-halo': { AccHeadPrimary: '#ecc66f' },
  'eyewear-round': { AccPrimaryMat: '#313851' },
  'eyewear-browline': { AccPrimaryMat: '#4a3233' },
  'eyewear-shades': { AccPrimaryMat: '#733d29' },
  'eyewear-starShades': { AccPrimaryMat: '#bb4372', AccLensStar: '#fa709b' },
  'eyewear-visor': { AccPrimaryMat: '#3f6784' },
  'detail-nosePatch': { AccPatchBase: '#de9d82' },
}

const resolution = 120
const mismatchedPairs = new Set(['jewelry-lostKeys', 'jewelry-laundryDay', 'jewelry-rainCheck'])

export function WardrobeThumbnails({ modelUrl, onThumbnail }: {
  modelUrl: string
  onThumbnail: (key: string, image: string) => void
}) {
  const { scene: source } = useGLTF(modelUrl, '/draco/')
  const queue = useRef(0)
  const target = useRef<THREE.WebGLRenderTarget | null>(null)

  useEffect(() => {
    const texture = new THREE.WebGLRenderTarget(resolution, resolution)
    target.current = texture
    return () => {
      target.current = null
      texture.dispose()
    }
  }, [])

  useFrame(({ gl }) => {
    if (!target.current || queue.current >= products.length || gl.getContext().isContextLost()) return
    const { key, names } = products[queue.current++]
    const gear = new THREE.Group()
    for (const name of names) {
      const object = source.getObjectByName(name)
      if (object) {
        const clone = object.clone()
        clone.visible = true
        gear.add(clone)
      }
    }
    const jewelry = key.startsWith('jewelry-')
    const headwear = key.startsWith('headwear-')
    const bounds = new THREE.Box3()
    if (jewelry) {
      const showPair = mismatchedPairs.has(key)
      const sides = [new THREE.Box3(), new THREE.Box3()]
      const pieces: { object: THREE.Object3D; side: number }[] = []
      gear.traverse((object) => { if (object.userData.pendulum) object.rotation.set(0, 0, 0) })
      gear.updateWorldMatrix(true, true)
      gear.traverseVisible((object) => {
        if (!(object as THREE.Mesh).isMesh) return
        const piece = new THREE.Box3().setFromObject(object, true)
        const side = piece.min.x + piece.max.x < 0 ? 0 : 1
        sides[side].union(piece)
        pieces.push({ object, side })
      })
      if (showPair && sides.every((side) => !side.isEmpty())) {
        const offset = [-sides[0].max.x - 0.026, -sides[1].min.x + 0.026]
        for (const { object, side } of pieces) object.position.x += offset[side]
        bounds.setFromObject(gear, true)
      } else {
        // Frame one of a matching pair so studs and drops read at tile size.
        for (const { object, side } of pieces) object.visible = side === 1
        bounds.copy(sides[1])
      }
    } else {
      bounds.setFromObject(gear, true)
    }
    if (bounds.isEmpty()) return

    const materials = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>()
    const colors = catalogColors[key]
    gear.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const tint = (source: THREE.Material) => {
        const original = source as THREE.MeshStandardMaterial
        const color = colors?.[source.name]
        if (!color || !original.color) return source
        let material = materials.get(original)
        if (!material) {
          material = original.clone()
          material.color.set(color)
          materials.set(original, material)
        }
        return material
      }
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tint) : tint(mesh.material)
    })

    const scene = new THREE.Scene()
    scene.add(gear, new THREE.HemisphereLight('#faf4ff', '#e4c7bd', 2.1))
    const light = new THREE.DirectionalLight('#fff3e0', 2.5)
    light.position.set(-2, 3, 4)
    scene.add(light)

    const center = bounds.getCenter(new THREE.Vector3())
    const size = bounds.getSize(new THREE.Vector3())
    const radius = Math.max(size.x, size.y, size.z) * 0.56
    const camera = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0.1, 12)
    const view = key === 'headwear-windUpKey' ? new THREE.Vector3(1.0, 0.5, -4)
      : jewelry ? new THREE.Vector3(1.8, 0.48, 3.4)
      : headwear ? new THREE.Vector3(1.8, 1.48, 4) : new THREE.Vector3(0.58, 0.40, 4)
    camera.position.copy(center).add(view)
    camera.lookAt(center)

    const savedTarget = gl.getRenderTarget()
    const previousClearColor = gl.getClearColor(new THREE.Color())
    const previousClearAlpha = gl.getClearAlpha()
    const pixels = new Uint8Array(resolution * resolution * 4)
    try {
      gl.setRenderTarget(target.current)
      gl.setClearColor(0, 0)
      gl.clear()
      gl.render(scene, camera)
      gl.readRenderTargetPixels(target.current, 0, 0, resolution, resolution, pixels)
    } finally {
      gl.setRenderTarget(savedTarget)
      gl.setClearColor(previousClearColor, previousClearAlpha)
      materials.forEach((material) => material.dispose())
    }

    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = resolution
    const context = canvas.getContext('2d')
    if (!context) return
    const image = context.createImageData(resolution, resolution)
    for (let y = 0; y < resolution; y++) {
      const start = (resolution - 1 - y) * resolution * 4
      image.data.set(pixels.subarray(start, start + resolution * 4), y * resolution * 4)
    }
    // The render target stores linear pixels. Convert them for the browser's sRGB canvas.
    for (let i = 0; i < image.data.length; i += 4) {
      const alpha = image.data[i + 3] / 255
      if (!alpha) continue
      for (let channel = i; channel < i + 3; channel++) {
        const linear = Math.min(1, image.data[channel] / (255 * alpha))
        image.data[channel] = 255 * (linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055)
      }
    }
    context.putImageData(image, 0, 0)
    onThumbnail(key, canvas.toDataURL())
  })

  return null
}
