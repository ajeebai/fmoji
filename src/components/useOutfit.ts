import { DRACOLoader, GLTFLoader } from 'three-stdlib'
import * as THREE from 'three'
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { EARBUDS, EYEWEAR, FACE_DETAILS, HEADWEAR, JEWELRY, EDITION_HEADWEAR, EDITION_EYEWEAR } from '../wardrobeCatalog'
import type { MemojiConfig } from '../types'
import {
  createAcetateTextures,
  createAcousticMeshTextures,
  createBandageTextures,
  createBandanaPrint,
  createBrushedMetalTextures,
  createWoolFiberTextures,
  createMarblePearlTextures,
  type PBRTextureSet,
} from '../utils/proceduralTextures'

declare const __GEAR_URLS__: Record<string, string>

interface Spring1D {
  val: number
  vel: number
}

type FaceFit = { skin: number; patch: number; gems: number; brow: number }

type RigidSkinAnchor = {
  object: THREE.Object3D
  pivot: THREE.Vector3
  fit?: FaceFit
  supports: { mesh: THREE.Mesh; index: number }[]
  poses: { name: string; shift: THREE.Vector3; rotation: THREE.Quaternion }[]
}

// Share each procedural texture across the pieces that actually use it.
function lazyTexture(create: () => PBRTextureSet) {
  let value: PBRTextureSet | undefined
  return () => value ??= create()
}
const knit = lazyTexture(createWoolFiberTextures)
const marble = lazyTexture(createMarblePearlTextures)
const metal = lazyTexture(createBrushedMetalTextures)
const acetate = lazyTexture(createAcetateTextures)
const meshFabric = lazyTexture(createAcousticMeshTextures)
const bandage = lazyTexture(createBandageTextures)
const bandana = lazyTexture(createBandanaPrint)

export function preparePiece(accScene: THREE.Group) {
  const pendulums: { pivot: THREE.Object3D; frequency: number; limit: number; pitch: Spring1D; roll: Spring1D }[] = []
  const morphMeshes: { mesh: THREE.Mesh; weights: [string, number][] }[] = []
  const softCrowns: { mesh: THREE.Mesh; index: number }[] = []
  const skinAnchors: RigidSkinAnchor[] = []
  const materials: Record<string, THREE.MeshPhysicalMaterial> = {}

  if (accScene.getObjectByName('Acc_Beanie')) {
    const beanieMat = new THREE.MeshPhysicalMaterial({
      name: 'AccBeanieMat',
      color: new THREE.Color('#007aff'),
      map: knit().map,
      bumpMap: knit().bumpMap,
      bumpScale: 0.006,
      roughness: 0.94,
      metalness: 0.0,
      clearcoat: 0.0,
      sheen: 0.95,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color('#ffffff'),
    })
    materials['AccBeanieMat'] = beanieMat
    const beanieBinding = beanieMat.clone()
    beanieBinding.name = 'AccBeanieBinding'
    beanieBinding.map = null
    beanieBinding.roughnessMap = null
    beanieBinding.bumpMap = null
    materials.AccBeanieBinding = beanieBinding
  }
  if (accScene.getObjectByName('Acc_EditorialDiscs')) {
    const marbleMat = new THREE.MeshPhysicalMaterial({
      name: 'AccMarbleInlay',
      color: new THREE.Color('#ffffff'),
      map: marble().map,
      bumpMap: marble().bumpMap,
      bumpScale: 0.0035,
      roughnessMap: marble().roughnessMap,
      roughness: 0.22,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      iridescence: 0.78,
      iridescenceIOR: 1.38,
      envMapIntensity: 1.35,
    })
    materials['AccMarbleInlay'] = marbleMat
  }
  accScene.traverse((obj) => {
    if (typeof obj.userData.skinAnchor === 'string') {
      const { pivot, poses } = JSON.parse(obj.userData.skinAnchor) as {
        pivot: [number, number, number]
        poses: Record<string, [number, number, number, number, number, number, number]>
      }
      skinAnchors.push({
        object: obj,
        pivot: new THREE.Vector3(...pivot),
        fit: typeof obj.userData.faceFit === 'string' ? JSON.parse(obj.userData.faceFit) as FaceFit : undefined,
        supports: obj.children.flatMap((child) => {
          const mesh = child as THREE.Mesh
          const index = mesh.morphTargetDictionary?.wearReach
          return index === undefined ? [] : [{ mesh, index }]
        }),
        poses: Object.entries(poses).map(([name, [x, y, z, qx, qy, qz, qw]]) => ({
          name,
          shift: new THREE.Vector3(x, y, z),
          rotation: new THREE.Quaternion(qx, qy, qz, qw),
        })),
      })
    }
    const motion = obj.userData.pendulum
    if (Array.isArray(motion) && motion.length === 2 && motion.every(Number.isFinite)) {
      const [frequency, limit] = motion
      pendulums.push({ pivot: obj, frequency, limit, pitch: { val: 0, vel: 0 }, roll: { val: 0, vel: 0 } })
    }
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh
      if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
        const { clothSettle, wearReach, ...poseWeights } = mesh.morphTargetDictionary
        if (clothSettle !== undefined) softCrowns.push({ mesh, index: clothSettle })
        const weights = Object.entries(poseWeights)
        if (weights.length) morphMeshes.push({ mesh, weights })
      }
      mesh.castShadow = true
      mesh.receiveShadow = true

      const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
      if (m?.name === 'AccBeanieCloth') {
        mesh.material = materials.AccBeanieMat
        return
      }
      if (m?.name === 'AccBeanieHem') {
        mesh.material = materials.AccBeanieBinding
        return
      }
      if (mesh.name.startsWith('EditorialDiscInlay')) {
        mesh.material = materials.AccMarbleInlay
        return
      }

      if (m) {
        if (!materials[m.name]) {
          const std = m as THREE.MeshStandardMaterial
          const phys = new THREE.MeshPhysicalMaterial({
            name: m.name,
            color: std.color ? std.color.clone() : new THREE.Color('#22242a'),
            roughness: std.roughness ?? 0.2,
            metalness: std.metalness ?? 0.3,
            clearcoat: 0.7,
            clearcoatRoughness: 0.12,
          })
          if (m.name.startsWith('Acc_')) {
            phys.opacity = std.opacity
            phys.transparent = std.transparent
            phys.depthWrite = std.depthWrite
            phys.side = std.side
            phys.forceSinglePass = std.transparent
            phys.clearcoat = (std as THREE.MeshPhysicalMaterial).clearcoat ?? 0
            if (m.name.endsWith('Shell') || m.name.endsWith('Binding')) {
              phys.sheen = phys.roughness > 0.7 ? 0.62 : 0.18
              phys.sheenRoughness = 0.83
            }
            if (m.name === 'Acc_VandalShell') {
              phys.color.set('#ffffff')
              phys.map = bandana().map ?? null
              phys.bumpMap = meshFabric().bumpMap ?? null
              phys.bumpScale = 0.005
              phys.side = THREE.DoubleSide
            } else if (m.name === 'Acc_DevilEyes') {
              phys.emissive.set('#ff071d')
              phys.emissiveIntensity = 0.85
            } else if (m.name === 'Acc_PiratePatchFrame') {
              phys.bumpMap = bandage().bumpMap ?? null
              phys.bumpScale = 0.004
            } else if (m.name === 'Acc_ScoutGlass') {
              phys.transparent = true
              phys.opacity = 0.55
              phys.depthWrite = false
              phys.emissive.set('#198f28')
              phys.emissiveIntensity = 0.16
            } else if (m.name === 'Acc_ScoutReadout') {
              phys.emissive.set('#74fc7a')
              phys.emissiveIntensity = 0.65
            }
          } else if (m.name === 'AccLensClear') {
            phys.transparent = true
            phys.opacity = 0.22
            phys.roughness = 0.04
            phys.metalness = 0.08
            phys.clearcoat = 1.0
            phys.depthWrite = false
          } else if (m.name === 'AccLensDark') {
            phys.color.set('#080b12')
            phys.roughness = 0.03
            phys.metalness = 0.85
            phys.clearcoat = 1.0
            phys.clearcoatRoughness = 0.04
            phys.envMapIntensity = 1.4
          } else if (m.name === 'AccLensStar') {
            phys.color.set('#ff3b5c')
            phys.transparent = true
            phys.opacity = 0.78
            phys.roughness = 0.04
            phys.metalness = 0.25
            phys.clearcoat = 1.0
            phys.iridescence = 0.55
          } else if (m.name === 'AccPodShell') {
            phys.clearcoat = 0.68
            phys.clearcoatRoughness = 0.14
            phys.iridescence = 0.41
            phys.iridescenceThicknessRange = [130, 375]
            phys.transmission = 0.31
            phys.thickness = 0.052
          } else if (m.name === 'AccPodChrome' || m.name === 'AccHardware') {
            phys.clearcoat = 0.48
            phys.clearcoatRoughness = 0.15
            phys.envMapIntensity = 1.20
          } else if (m.name === 'AccPodSeal') {
            phys.clearcoat = 0.03
          } else if (m.name === 'AccCushion') {
            phys.color.set('#1e2028')
            phys.bumpMap = meshFabric().bumpMap ?? null
            phys.bumpScale = 0.008
            phys.roughness = 0.86
            phys.metalness = 0.0
            phys.clearcoat = 0.0
            phys.sheen = 0.52
          } else if (m.name === 'AccGold') {
            phys.color.set('#f5be3b')
            phys.bumpMap = metal().bumpMap ?? null
            phys.bumpScale = 0.0035
            phys.roughnessMap = metal().roughnessMap ?? null
            phys.metalness = 0.96
            phys.roughness = 0.26
            phys.clearcoat = 0.8
          } else if (m.name === 'AccMetalAccent') {
            phys.color.set('#e2e6ee')
            phys.bumpMap = metal().bumpMap ?? null
            phys.bumpScale = 0.003
            phys.metalness = 0.96
            phys.roughness = 0.18
          } else if (m.name === 'AccPearl') {
            phys.color.set('#ffffff')
            phys.roughness = 0.08
            phys.clearcoat = 1.0
            phys.iridescence = 0.55
          } else if (m.name === 'AccCrystalGem') {
            phys.color.set('#ffffff')
            phys.roughness = 0.02
            phys.metalness = 0.14
            phys.ior = 2.1
            phys.clearcoat = 1
            phys.clearcoatRoughness = 0.01
            phys.iridescence = 0.92
            phys.iridescenceIOR = 1.5
            phys.envMapIntensity = 1.9
          } else if (m.name === 'AccPatchBase') {
            phys.color.set('#f4c6a8')
            phys.map = bandage().map ?? null
            phys.bumpMap = bandage().bumpMap ?? null
            phys.bumpScale = 0.008
            phys.roughness = 0.84
            phys.metalness = 0.0
            phys.clearcoat = 0.04
            phys.sheen = 0.35
          } else if (m.name === 'AccPatchPad') {
            phys.color.set('#fff6f0')
            phys.bumpMap = meshFabric().bumpMap ?? null
            phys.bumpScale = 0.004
            phys.roughness = 0.88
            phys.metalness = 0.0
            phys.clearcoat = 0.0
          } else if (m.name === 'AccNosePad') {
            phys.color.set('#e0e5e7')
            phys.transparent = true
            phys.opacity = 0.45
            phys.depthWrite = false
            phys.roughness = 0.52
            phys.metalness = 0
            phys.clearcoat = 0.18
          } else if (m.name === 'AccHeadPrimary') {
            phys.bumpMap = metal().bumpMap ?? null
            phys.bumpScale = 0.0035
            phys.roughnessMap = metal().roughnessMap ?? null
          }
          materials[m.name] = phys
        }
        mesh.material = materials[m.name]
      }
    }
  })

  return {
    scene: accScene, pendulums, materials, morphMeshes, skinAnchors, softCrowns,
    windKey: accScene.getObjectByName('WindUpKeyPivot'),
    devilBody: accScene.getObjectByName('DevilBodyPivot'),
    devilTail: accScene.getObjectByName('DevilTailPivot'),
  }
}

type Piece = ReturnType<typeof preparePiece>

export function finishPiece(accRefs: Piece, config: MemojiConfig) {
  const frameMat = accRefs.materials['AccPrimaryMat']
  if (frameMat) {
    frameMat.color.set(config.eyewearColor)
    if (config.eyewear === 'visor') {
      frameMat.map = null
      frameMat.bumpMap = metal().bumpMap ?? null
      frameMat.roughnessMap = null
      frameMat.transparent = true
      frameMat.opacity = 0.82
      frameMat.emissive.set(config.eyewearColor)
      frameMat.emissiveIntensity = 0.32
      frameMat.roughness = 0.06
      frameMat.metalness = 0.55
      frameMat.iridescence = 0.85
    } else if (config.eyewear === 'shades') {
      frameMat.map = acetate().map ?? null
      frameMat.roughnessMap = acetate().roughnessMap ?? null
      frameMat.bumpMap = null
      frameMat.transparent = false
      frameMat.opacity = 1.0
      frameMat.emissive.set('#000000')
      frameMat.emissiveIntensity = 0
      frameMat.roughness = 0.24
      frameMat.metalness = 0.14
      frameMat.iridescence = 0.0
    } else {
      frameMat.map = null
      frameMat.bumpMap = metal().bumpMap ?? null
      frameMat.roughnessMap = metal().roughnessMap ?? null
      frameMat.bumpScale = 0.003
      frameMat.transparent = false
      frameMat.opacity = 1.0
      frameMat.emissive.set('#000000')
      frameMat.emissiveIntensity = 0
      frameMat.roughness = 0.22
      frameMat.metalness = 0.88
      frameMat.iridescence = 0.0
    }
    frameMat.needsUpdate = true
  }

  const starLensMat = accRefs.materials['AccLensStar']
  if (starLensMat && config.eyewear === 'starShades') {
    starLensMat.color.set(config.eyewearColor === '#1d1d1f' ? '#ff3b5c' : config.eyewearColor)
    starLensMat.needsUpdate = true
  }

  const patchMat = accRefs.materials['AccPatchBase']
  if (patchMat && config.nosePatch) {
    patchMat.color.set(config.nosePatchColor)
    patchMat.needsUpdate = true
  }

  const beanieMat = accRefs.materials['AccBeanieMat']
  if (beanieMat) {
    beanieMat.color.set(config.headwearColor)
    beanieMat.needsUpdate = true
  }

  const binding = accRefs.materials.AccBeanieBinding
  if (binding) {
    binding.color.set(config.beanieTrimColor ?? config.headwearColor)
    if (config.beanieTrimColor === null) binding.color.multiplyScalar(0.70)
  }
  accRefs.materials.AccHardware?.color.set({
    silver: '#dce4ee', gunmetal: '#667387',
  }[config.hardwareFinish])

  const hat = EDITION_HEADWEAR.find(({ id }) => id === config.headwear)
  if (hat) accRefs.materials[`${hat.product[0]}Shell`]?.color.set(config.headwearColor)
  accRefs.materials.AccPodShell?.color.set(config.earbudColor)
  accRefs.materials.AccWindKeyBrass?.color.set(config.headwearColor)
  const frame = EDITION_EYEWEAR.find(({ id }) => id === config.eyewear)
  if (frame) accRefs.materials[`${frame.product[0]}Frame`]?.color.set(config.eyewearColor)
  accRefs.materials.Acc_PiratePatchFrame?.color.set(config.eyewearColor)
  if (config.eyewear === 'scouter') accRefs.materials.Acc_ScouterFrame?.color.set(config.eyewearColor)

  const headAccMat = accRefs.materials['AccHeadPrimary']
  if (headAccMat) {
    headAccMat.color.set(config.headwearColor)
    if (config.headwear === 'halo') {
      headAccMat.emissive.set(config.headwearColor)
      headAccMat.emissiveIntensity = 0.95
      headAccMat.metalness = 0.35
      headAccMat.roughness = 0.14
    } else if (config.headwear === 'crown') {
      headAccMat.emissive.set('#000000')
      headAccMat.emissiveIntensity = 0
      headAccMat.metalness = 0.92
      headAccMat.roughness = 0.24
    } else {
      headAccMat.emissive.set('#000000')
      headAccMat.emissiveIntensity = 0
      headAccMat.metalness = 0.62
      headAccMat.roughness = 0.28
    }
    headAccMat.needsUpdate = true
  }
}

function product(items: readonly { id: string; product?: readonly string[] }[], id: string) {
  return items.find(item => item.id === id)?.product ?? []
}

export function equippedPieces(config: MemojiConfig) {
  return [
    ...product(HEADWEAR, config.headwear),
    ...product(EYEWEAR, config.eyewear),
    ...product(JEWELRY, config.earrings),
    ...(config.earbuds ? EARBUDS.product : []),
    ...FACE_DETAILS.flatMap(item => config[item.id] ? item.product : []),
  ]
}

// Keep cached pieces detached when not worn. In particular, a late response
// after a quick outfit change must never put the previous hat on the head.
const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/').setWorkerLimit(2))
const loaded = new Map<string, Piece>()
const requests = new Map<string, Promise<Piece>>()

export function loadPiece(name: string) {
  const cached = loaded.get(name)
  if (cached) return Promise.resolve(cached)
  const existing = requests.get(name)
  if (existing) return existing
  const url = __GEAR_URLS__[name]
  if (!url) return Promise.reject(new Error('Unknown wardrobe piece ' + name))
  const request = loader.loadAsync(url).then(({ scene }) => {
    const piece = preparePiece(scene)
    loaded.set(name, piece)
    return piece
  }).finally(() => requests.delete(name))
  requests.set(name, request)
  return request
}

export function useOutfit(config: MemojiConfig) {
  const [revision, refresh] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const names = useMemo(() => equippedPieces(config), [
    config.headwear, config.eyewear, config.earrings, config.earbuds, config.nosePatch,
    config.browBar, config.faceGems, config.vandalMask,
  ])
  const pieces = useMemo(() => names.flatMap(name => loaded.get(name) ?? []), [names, revision])
  useEffect(() => {
    let active = true
    setFailed(false)
    for (const name of names) {
      const cached = loaded.get(name)
      if (cached && pieces.includes(cached)) continue
      loadPiece(name).then(
        () => { if (active) refresh(n => n + 1) },
        () => { if (active) setFailed(true) },
      )
    }
    return () => { active = false }
  }, [names, attempt, pieces])

  useLayoutEffect(() => {
    for (const piece of pieces) finishPiece(piece, config)
  }, [pieces, config])

  return {
    pieces,
    pending: pieces.length < names.length,
    failed,
    retry: () => setAttempt(n => n + 1),
  }
}
