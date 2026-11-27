import { useCallback, useEffect, useMemo, useRef } from 'react'
import { ThreeEvent, useFrame } from '@react-three/fiber'
import { useGLTF, useTexture } from '@react-three/drei'
import * as THREE from 'three'
import {
  AnimeFxType,
  BlendshapeMap,
  CartoonAnimStyle,
  HeadTransform,
  MemojiConfig,
} from '../types'
import {
  createAcetateTextures,
  createAcousticMeshTextures,
  createBandageTextures,
  createBrushedMetalTextures,
  createChunkyKnitTextures,
  createDenimTwillTextures,
  createMarblePearlTextures,
  deriveSkinMicroMapsFromNormal,
} from '../utils/proceduralTextures'
import {
  createFaceArtMaps,
  localPointToSurfaceUV,
  renderMakeupArt,
  renderTattooAtlas,
} from '../utils/faceArtCanvas'
import { AnimeFxProps } from './AnimeFxProps'

interface FetumojiModelProps {
  config: MemojiConfig
  manualShapes: BlendshapeMap
  manualHead: HeadTransform
  animStyle: CartoonAnimStyle
  fxType: AnimeFxType
  presetTriggerCount: number
  isLive: boolean
  liveShapesRef: React.MutableRefObject<BlendshapeMap>
  liveHeadRef: React.MutableRefObject<HeadTransform>
  selectedTattooId: string | null
  isTattooTab: boolean
  onSelectTattoo: (id: string | null) => void
  onMoveTattoo: (id: string, u: number, v: number) => void
  onDraggingTattooChange: (dragging: boolean) => void
  suppressGizmoRef: React.MutableRefObject<boolean>
}

interface Spring1D {
  val: number
  vel: number
}

interface TattooDragState {
  active: boolean
  id: string
  mirroredGrab: boolean
  targetU: number
  targetV: number
  curU: number
  curV: number
  velU: number
  velV: number
  offsetU: number
  offsetV: number
  coasting: boolean
}

function stepSpring(s: Spring1D, target: number, stiffness: number, damping: number, dt: number): number {
  const force = (target - s.val) * stiffness - s.vel * damping
  s.vel += force * dt
  s.val += s.vel * dt
  return s.val
}

/** Fine organic papillae micro-bump for wet realistic Animoji tongue */
function createTongueBumpTexture(): THREE.CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const data = img.data
  let seed = 4201
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
  for (let i = 0; i < data.length; i += 4) {
    const v = 122 + Math.floor((rand() - 0.5) * 44)
    data[i] = v
    data[i + 1] = v
    data[i + 2] = v
    data[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(4, 4)
  tex.needsUpdate = true
  return tex
}

export function FetumojiModel({
  config,
  manualShapes,
  manualHead,
  animStyle,
  fxType,
  presetTriggerCount,
  isLive,
  liveShapesRef,
  liveHeadRef,
  selectedTattooId,
  isTattooTab,
  onSelectTattoo,
  onMoveTattoo,
  onDraggingTattooChange,
  suppressGizmoRef,
}: FetumojiModelProps) {
  const { scene: headScene } = useGLTF('/models/fetumoji_head.glb', '/draco/')
  const { scene: accScene } = useGLTF('/models/fetumoji_accessories.glb', '/draco/')
  const skinNormalMap = useTexture('/textures/micro_normal.jpg')

  const headGroupRef = useRef<THREE.Group>(null)
  const blinkTimerRef = useRef(3.2)
  const blinkAmountRef = useRef(0)

  // Real-time 1024×1024 Face Makeup + Lip Gloss + Universal Cylindrical Draggable Tattoo canvases!
  const faceArtMaps = useMemo(() => createFaceArtMaps(), [])
  useEffect(() => {
    return () => {
      faceArtMaps.colorTex.dispose()
      faceArtMaps.finishTex.dispose()
      faceArtMaps.tattooTex.dispose()
    }
  }, [faceArtMaps])

  // Tactile frictional tattoo drag state (runs inside useFrame for 60fps silk-gliding!)
  const dragRef = useRef<TattooDragState | null>(null)
  const hoveredTattooIdRef = useRef<string | null>(null)
  const tattoosRef = useRef(config.tattoos)
  tattoosRef.current = config.tattoos
  const selectedIdRef = useRef(selectedTattooId)
  selectedIdRef.current = selectedTattooId
  const isTattooTabRef = useRef(isTattooTab)
  isTattooTabRef.current = isTattooTab
  const lastGizmoSuppressedRef = useRef(false)

  // Derive realistic micro-roughness & micro-specular maps directly from `/textures/micro_normal.jpg`!
  const skinMicroMaps = useMemo(() => {
    if (skinNormalMap.image) {
      return deriveSkinMicroMapsFromNormal(skinNormalMap.image)
    }
    return null
  }, [skinNormalMap])

  useEffect(() => {
    return () => {
      skinMicroMaps?.roughnessMap.dispose()
      skinMicroMaps?.specularMap.dispose()
    }
  }, [skinMicroMaps])

  // Bespoke procedural PBR texture suite giving every accessory unique real-world materialism!
  const accTextures = useMemo(
    () => ({
      marble: createMarblePearlTextures(),
      knit: createChunkyKnitTextures(),
      metal: createBrushedMetalTextures(),
      acetate: createAcetateTextures(),
      mesh: createAcousticMeshTextures(),
      bandage: createBandageTextures(),
      denim: createDenimTwillTextures(),
    }),
    []
  )

  useEffect(() => {
    return () => {
      Object.values(accTextures).forEach((set) => {
        set.map?.dispose()
        set.bumpMap?.dispose()
        set.roughnessMap?.dispose()
        set.specularMap?.dispose()
      })
    }
  }, [accTextures])

  // Persistent GPU uniforms for zero-recompile SSS, micro-roughness mix, Makeup, & Cylindrical Tattoos!
  const skinShaderUniforms = useRef({
    uSssStrength: { value: config.sssStrength },
    uSssTint: { value: new THREE.Color('#ff6b8b') },
    uLashCreaseBoost: { value: 0.0 },
    uMicroMix: { value: config.skinNormalScale },
    uFaceArtMap: { value: faceArtMaps.colorTex },
    uFaceFinishMap: { value: faceArtMaps.finishTex },
    uTattooMap: { value: faceArtMaps.tattooTex },
  })

  // Crisp 2nd-order damped spring states (pop into pose on change, then settle 100% still!)
  const pitchSpring = useRef<Spring1D>({ val: 0, vel: 0 })
  const yawSpring = useRef<Spring1D>({ val: 0, vel: 0 })
  const rollSpring = useRef<Spring1D>({ val: 0, vel: 0 })
  const squashSpring = useRef<Spring1D>({ val: 1, vel: 0 })
  const morphSpringsRef = useRef<Record<string, Spring1D>>({})

  // Subtle pendulum dangle springs for earlobe-pivoted Gold Hoops & Editorial Marble Discs!
  const hoopZSpring = useRef<Spring1D>({ val: 0, vel: 0 })
  const hoopXSpring = useRef<Spring1D>({ val: 0, vel: 0 })
  const prevHeadRotRef = useRef({ x: 0, y: 0, z: 0 })

  const tongueBump = useMemo(() => createTongueBumpTexture(), [])
  useEffect(() => () => tongueBump.dispose(), [tongueBump])

  // Sync repeat tiling across normal, micro-roughness & micro-specular maps simultaneously!
  useEffect(() => {
    const repeat = Math.max(8, Math.min(56, 56 - config.skinNormalSize * 0.48))
    skinNormalMap.wrapS = THREE.RepeatWrapping
    skinNormalMap.wrapT = THREE.RepeatWrapping
    skinNormalMap.anisotropy = 8
    skinNormalMap.repeat.set(repeat, repeat)
    skinNormalMap.needsUpdate = true

    if (skinMicroMaps) {
      skinMicroMaps.roughnessMap.repeat.set(repeat, repeat)
      skinMicroMaps.roughnessMap.needsUpdate = true
      skinMicroMaps.specularMap.repeat.set(repeat, repeat)
      skinMicroMaps.specularMap.needsUpdate = true
    }
  }, [skinNormalMap, skinMicroMaps, config.skinNormalSize])

  // Repaint Makeup + Wet Lip Gloss atlas when makeup settings change
  useEffect(() => {
    renderMakeupArt(faceArtMaps, {
      makeup: config.makeup,
      makeupColor: config.makeupColor,
      lipGloss: config.lipGloss,
    })
  }, [faceArtMaps, config.makeup, config.makeupColor, config.lipGloss])

  // Repaint Draggable Universal Tattoos atlas when tattoos or active selection change
  useEffect(() => {
    const drag = dragRef.current
    renderTattooAtlas(faceArtMaps, config.tattoos, {
      activeId: selectedTattooId,
      hoveredId: hoveredTattooIdRef.current,
      showGizmo: !suppressGizmoRef.current && (isTattooTab || Boolean(hoveredTattooIdRef.current)),
      dragOverride: drag && (drag.active || drag.coasting) ? { id: drag.id, u: drag.curU, v: drag.curV } : null,
    })
  }, [faceArtMaps, config.tattoos, selectedTattooId, isTattooTab, suppressGizmoRef])

  // Global pointer-up listener guarantees OrbitControls ALWAYS resumes & final frictional spot commits!
  useEffect(() => {
    const onGlobalUp = () => {
      const drag = dragRef.current
      if (!drag || !drag.active) return
      drag.active = false
      drag.coasting = true
      document.body.style.cursor = 'auto'
      onDraggingTattooChange(false)
      onMoveTattoo(drag.id, drag.targetU, drag.targetV)
    }
    window.addEventListener('pointerup', onGlobalUp)
    window.addEventListener('pointercancel', onGlobalUp)
    return () => {
      window.removeEventListener('pointerup', onGlobalUp)
      window.removeEventListener('pointercancel', onGlobalUp)
      document.body.style.cursor = 'auto'
    }
  }, [onDraggingTattooChange, onMoveTattoo])

  // Helper: find closest placed tattoo in surface UV space (handles mirrored twins seamlessly!)
  const findHitTattoo = useCallback((u: number, v: number) => {
    let best: { id: string; mirroredGrab: boolean; dist: number; u: number; v: number } | null = null
    for (const s of tattoosRef.current) {
      const hitRadius = 0.068 + s.size * 0.036
      const d1 = Math.hypot(u - s.u, v - s.v)
      if (d1 < hitRadius && (!best || d1 < best.dist)) {
        best = { id: s.id, mirroredGrab: false, dist: d1, u: s.u, v: s.v }
      }
      if (s.mirrored && Math.abs(s.u - 0.5) > 0.025) {
        const mu = 1 - s.u
        const d2 = Math.hypot(u - mu, v - s.v)
        if (d2 < hitRadius && (!best || d2 < best.dist)) {
          best = { id: s.id, mirroredGrab: true, dist: d2, u: mu, v: s.v }
        }
      }
    }
    return best
  }, [])

  const getLocalSurfaceUV = useCallback((worldPoint: THREE.Vector3) => {
    if (!headGroupRef.current) return null
    const localPt = headGroupRef.current.worldToLocal(worldPoint.clone())
    if (localPt.z < -0.05) return null
    return localPointToSurfaceUV(localPt)
  }, [])

  const handleHeadPointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (tattoosRef.current.length === 0) return
      const surf = getLocalSurfaceUV(e.point)
      if (!surf) return

      let hit = findHitTattoo(surf.u, surf.v)
      // When inside the Tattoos tab, tapping anywhere on the face smoothly grabs & glides the selected tattoo there!
      if (!hit && isTattooTabRef.current) {
        const active =
          tattoosRef.current.find((t) => t.id === selectedIdRef.current) ??
          tattoosRef.current[tattoosRef.current.length - 1]
        if (active) {
          hit = { id: active.id, mirroredGrab: false, dist: 0, u: active.u, v: active.v }
          e.stopPropagation()
          onSelectTattoo(active.id)
          onDraggingTattooChange(true)
          document.body.style.cursor = 'grabbing'
          dragRef.current = {
            active: true,
            id: active.id,
            mirroredGrab: false,
            targetU: surf.u,
            targetV: surf.v,
            curU: active.u,
            curV: active.v,
            velU: 0,
            velV: 0,
            offsetU: 0,
            offsetV: 0,
            coasting: false,
          }
          return
        }
      }

      if (!hit) return
      const stamp = tattoosRef.current.find((t) => t.id === hit!.id)
      if (!stamp) return

      e.stopPropagation()
      onSelectTattoo(stamp.id)
      onDraggingTattooChange(true)
      document.body.style.cursor = 'grabbing'
      dragRef.current = {
        active: true,
        id: stamp.id,
        mirroredGrab: hit.mirroredGrab,
        targetU: stamp.u,
        targetV: stamp.v,
        curU: stamp.u,
        curV: stamp.v,
        velU: 0,
        velV: 0,
        offsetU: hit.u - surf.u,
        offsetV: hit.v - surf.v,
        coasting: false,
      }
    },
    [findHitTattoo, getLocalSurfaceUV, onDraggingTattooChange, onSelectTattoo]
  )

  const handleHeadPointerMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (tattoosRef.current.length === 0) return
      const surf = getLocalSurfaceUV(e.point)
      if (!surf) return

      const drag = dragRef.current
      if (drag && drag.active) {
        e.stopPropagation()
        const rawU = THREE.MathUtils.clamp(surf.u + drag.offsetU, 0.08, 0.92)
        const rawV = THREE.MathUtils.clamp(surf.v + drag.offsetV, 0.08, 0.9)
        drag.targetU = drag.mirroredGrab ? 1 - rawU : rawU
        drag.targetV = rawV
        return
      }

      const hit = findHitTattoo(surf.u, surf.v)
      const nextHover = hit?.id ?? null
      if (nextHover !== hoveredTattooIdRef.current) {
        hoveredTattooIdRef.current = nextHover
        renderTattooAtlas(faceArtMaps, tattoosRef.current, {
          activeId: selectedIdRef.current,
          hoveredId: nextHover,
          showGizmo: !suppressGizmoRef.current && (isTattooTabRef.current || Boolean(nextHover)),
        })
      }
      document.body.style.cursor = nextHover || isTattooTabRef.current ? 'grab' : 'auto'
    },
    [faceArtMaps, findHitTattoo, getLocalSurfaceUV, suppressGizmoRef]
  )

  const handleHeadPointerOut = useCallback(() => {
    if (!dragRef.current?.active) {
      document.body.style.cursor = 'auto'
    }
    if (hoveredTattooIdRef.current !== null) {
      hoveredTattooIdRef.current = null
      renderTattooAtlas(faceArtMaps, tattoosRef.current, {
        activeId: selectedIdRef.current,
        hoveredId: null,
        showGizmo: !suppressGizmoRef.current && isTattooTabRef.current,
      })
    }
  }, [faceArtMaps, suppressGizmoRef])

  // Update backlit SSS tint & micro-roughness blend strength
  useEffect(() => {
    skinShaderUniforms.current.uSssStrength.value = config.sssStrength
    skinShaderUniforms.current.uMicroMix.value = config.skinNormalScale
    const baseRose = new THREE.Color('#ff6080')
    const bg = new THREE.Color(config.bgColor)
    baseRose.lerp(bg, 0.22)
    skinShaderUniforms.current.uSssTint.value.copy(baseRose)
  }, [config.sssStrength, config.skinNormalScale, config.bgColor])

  // Crisp one-shot anime/cartoon pop when switching expressions, then settle completely still!
  useEffect(() => {
    if (presetTriggerCount === 0 || isLive) return
    if (animStyle === 'recoil') {
      squashSpring.current.vel += 2.2
      pitchSpring.current.vel -= 1.8
    } else if (animStyle === 'bounce' || animStyle === 'excited' || animStyle === 'laugh') {
      squashSpring.current.vel -= 1.8
    } else if (animStyle === 'jaunty' || animStyle === 'snap' || animStyle === 'cocky') {
      squashSpring.current.vel -= 1.2
      rollSpring.current.vel += 1.2
    } else if (animStyle === 'tremble' || animStyle === 'puff') {
      squashSpring.current.vel -= 1.6
    } else if (animStyle !== 'calm') {
      squashSpring.current.vel -= 0.9
    }
  }, [presetTriggerCount, animStyle, isLive])

  // Prepare head meshes, editorial materialism PBR shader, & surface-conformal cheek blush!
  const headRefs = useMemo(() => {
    const morphMeshes: THREE.Mesh[] = []
    const skinBlushTargets: {
      geo: THREE.BufferGeometry
      baseColors: Float32Array
      blushMask: Float32Array
    }[] = []
    let eyeLeft: THREE.Object3D | null = null
    let eyeRight: THREE.Object3D | null = null
    const materials: Record<string, THREE.MeshPhysicalMaterial> = {}

    const upgradeToPhysical = (
      orig: THREE.Material,
      hasVertexColors: boolean,
      hasLookDevAttr: boolean
    ): THREE.MeshPhysicalMaterial => {
      const key = `${orig.name}_${hasVertexColors ? 'vc' : 'plain'}_${hasLookDevAttr ? 'ld' : 'nold'}`
      if (materials[key]) return materials[key]
      const std = orig as THREE.MeshStandardMaterial
      const phys = new THREE.MeshPhysicalMaterial({
        name: orig.name,
        color: std.color ? std.color.clone() : new THREE.Color('#ffffff'),
        roughness: std.roughness ?? 0.34,
        metalness: std.metalness ?? 0.0,
        vertexColors: hasVertexColors,
      })

      if (orig.name === 'FetumojiSkin') {
        phys.sheen = 0.52
        phys.sheenRoughness = 0.45
        phys.sheenColor = new THREE.Color('#fff2ec')
        phys.clearcoat = 0.26
        phys.clearcoatRoughness = 0.24
        phys.normalMap = skinNormalMap
        phys.normalScale = new THREE.Vector2(0.11, 0.11)
        if (skinMicroMaps) {
          phys.roughnessMap = skinMicroMaps.roughnessMap
          phys.specularIntensityMap = skinMicroMaps.specularMap
          phys.specularIntensity = 1.2
        }
        phys.envMapIntensity = 0.95

        // Inject real-time `_lookdev` + Makeup + Seamless Cylindrical Surface Tattoos + Pink-Ear SSS shader!
        if (hasLookDevAttr) {
          phys.customProgramCacheKey = () => 'fetumoji-skin-editorial-v12'
          phys.onBeforeCompile = (shader) => {
            shader.uniforms.uSssStrength = skinShaderUniforms.current.uSssStrength
            shader.uniforms.uSssTint = skinShaderUniforms.current.uSssTint
            shader.uniforms.uLashCreaseBoost = skinShaderUniforms.current.uLashCreaseBoost
            shader.uniforms.uMicroMix = skinShaderUniforms.current.uMicroMix
            shader.uniforms.uFaceArtMap = skinShaderUniforms.current.uFaceArtMap
            shader.uniforms.uFaceFinishMap = skinShaderUniforms.current.uFaceFinishMap
            shader.uniforms.uTattooMap = skinShaderUniforms.current.uTattooMap

            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                `#include <common>
                attribute vec3 _lookdev;
                varying vec3 vLookDev;
                varying vec3 vBasisPos;
                varying vec3 vWorldPosSss;
                varying vec3 vWorldNormSss;`
              )
              .replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                vLookDev = _lookdev;
                vBasisPos = position;`
              )
              .replace(
                '#include <worldpos_vertex>',
                `#include <worldpos_vertex>
                vec4 ldWorldPos = vec4( transformed, 1.0 );
                #ifdef USE_INSTANCING
                  ldWorldPos = instanceMatrix * ldWorldPos;
                #endif
                ldWorldPos = modelMatrix * ldWorldPos;
                vWorldPosSss = ldWorldPos.xyz;
                vWorldNormSss = normalize( mat3( modelMatrix ) * objectNormal );`
              )

            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                `#include <common>
                uniform float uSssStrength;
                uniform vec3 uSssTint;
                uniform float uLashCreaseBoost;
                uniform float uMicroMix;
                uniform sampler2D uFaceArtMap;
                uniform sampler2D uFaceFinishMap;
                uniform sampler2D uTattooMap;
                varying vec3 vLookDev;
                varying vec3 vBasisPos;
                varying vec3 vWorldPosSss;
                varying vec3 vWorldNormSss;`
              )
              .replace(
                '#include <color_fragment>',
                `#include <color_fragment>
                // 1) Conformal front-face Makeup & Wet Lip Gloss (strictly bounded so ZERO edge clamping ever smears!)
                vec2 fUvRaw = vec2( vBasisPos.x / 1.50 + 0.5, ( vBasisPos.y + 0.92 ) / 1.50 );
                float fInBounds =
                  smoothstep( 0.015, 0.045, fUvRaw.x ) * smoothstep( 0.985, 0.955, fUvRaw.x ) *
                  smoothstep( 0.015, 0.045, fUvRaw.y ) * smoothstep( 0.985, 0.955, fUvRaw.y ) *
                  smoothstep( 0.18, 0.40, vBasisPos.z );
                vec2 fUv = clamp( fUvRaw, 0.0, 1.0 );
                vec4 fArt = texture2D( uFaceArtMap, fUv );
                vec2 fFin = texture2D( uFaceFinishMap, fUv ).rg * fInBounds;
                diffuseColor.rgb = mix( diffuseColor.rgb, fArt.rgb, fArt.a * fInBounds );

                // 2) Seamless cylindrical basis-space Universal Draggable Tattoos (wraps nose, cheeks, temples, brow & chin!)
                float tTheta = atan( vBasisPos.x, max( 0.02, vBasisPos.z ) );
                vec2 tUvRaw = vec2( tTheta / 2.50 + 0.5, ( vBasisPos.y + 0.92 ) / 1.84 );
                float tInBounds =
                  smoothstep( 0.015, 0.045, tUvRaw.x ) * smoothstep( 0.985, 0.955, tUvRaw.x ) *
                  smoothstep( 0.015, 0.045, tUvRaw.y ) * smoothstep( 0.985, 0.955, tUvRaw.y ) *
                  smoothstep( -0.08, 0.14, vBasisPos.z );
                vec4 tArt = texture2D( uTattooMap, clamp( tUvRaw, 0.0, 1.0 ) );
                diffuseColor.rgb = mix( diffuseColor.rgb, tArt.rgb, tArt.a * tInBounds );

                // 3) Velvety lash-line crease depth around sockets & closed eyelids
                float lashDim = 1.0 - vLookDev.b * (0.14 + uLashCreaseBoost * 0.36);
                diffuseColor.rgb *= vec3( lashDim, lashDim * 0.96, lashDim * 0.98 );`
              )
              .replace(
                '#include <roughnessmap_fragment>',
                `#include <roughnessmap_fragment>
                roughnessFactor = mix( roughness, roughnessFactor, clamp( uMicroMix * 1.35, 0.15, 1.0 ) );
                roughnessFactor = clamp( roughnessFactor * mix( 0.68, 1.26, vLookDev.g ), 0.05, 0.98 );
                roughnessFactor = mix( roughnessFactor, 0.07, fFin.r * 0.92 );`
              )
              .replace(
                '#include <lights_fragment_end>',
                `#include <lights_fragment_end>
                {
                  vec3 N = normalize( vWorldNormSss );
                  vec3 V = normalize( cameraPosition - vWorldPosSss );
                  float thickness = vLookDev.r;
                  float fresnel = pow( 1.0 - max( dot( N, V ), 0.0 ), 2.2 );
                  vec3 backDir = normalize( vec3( 0.2, 0.55, -1.0 ) );
                  vec3 keyDir = normalize( vec3( 0.45, 0.65, 0.85 ) );
                  float backScatter = pow( clamp( dot( V, -backDir + N * 0.45 ), 0.0, 1.0 ), 2.1 );
                  float wrapFront = clamp( ( dot( N, keyDir ) + 0.55 ) / 1.55, 0.0, 1.0 );
                  vec3 earRose = vec3( 1.0, 0.28, 0.44 );
                  vec3 sssCol = mix( uSssTint, earRose, clamp( thickness * 1.15, 0.0, 1.0 ) );
                  float sssGlow = thickness * uSssStrength * ( 0.42 * fresnel + 0.58 * backScatter + 0.16 * wrapFront );
                  reflectedLight.directDiffuse += mix( diffuseColor.rgb, vec3( 1.0 ), 0.35 ) * sssCol * sssGlow;
                  reflectedLight.directSpecular += vec3( 1.0, 0.96, 0.98 ) * fFin.g * ( 0.16 + 0.36 * fresnel );
                }`
              )
          }
        }
      } else if (orig.name === 'BlackAnimojiEye') {
        phys.vertexColors = false
        phys.color.set('#010103')
        phys.roughness = 0.008
        phys.metalness = 0.02
        phys.ior = 1.54
        phys.clearcoat = 1.0
        phys.clearcoatRoughness = 0.004
        phys.envMapIntensity = 0.92
      } else if (orig.name === 'MouthInterior') {
        phys.color.set('#2c070e')
        phys.roughness = 0.48
        phys.metalness = 0.0
        phys.clearcoat = 0.18
        phys.clearcoatRoughness = 0.32
        phys.envMapIntensity = 0.04
        phys.side = THREE.DoubleSide
      } else if (orig.name === 'MouthVoidMat') {
        phys.vertexColors = false
        phys.color.set('#040102')
        phys.roughness = 0.98
        phys.metalness = 0.0
        phys.clearcoat = 0.0
        phys.envMapIntensity = 0.0
        phys.side = THREE.DoubleSide
      } else if (orig.name === 'TongueMat') {
        phys.color.set('#f5597b')
        phys.roughness = 0.22
        phys.clearcoat = 0.92
        phys.clearcoatRoughness = 0.1
        phys.sheen = 0.4
        phys.sheenColor = new THREE.Color('#ffacc0')
        phys.bumpMap = tongueBump
        phys.bumpScale = 0.0034
      } else if (orig.name === 'TeethMat') {
        phys.color.set('#fcfaf7')
        phys.roughness = 0.09
        phys.clearcoat = 0.95
        phys.clearcoatRoughness = 0.06
        phys.envMapIntensity = 0.92
      } else if (orig.name === 'GumMat') {
        phys.color.set('#9e2b44')
        phys.roughness = 0.26
        phys.clearcoat = 0.72
        phys.clearcoatRoughness = 0.16
      }

      materials[key] = phys
      materials[orig.name] = phys
      return phys
    }

    headScene.traverse((obj) => {
      if (obj.name === 'EyeLeft') eyeLeft = obj
      else if (obj.name === 'EyeRight') eyeRight = obj

      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh
        mesh.castShadow = true
        mesh.receiveShadow = true
        const hasVC = Boolean(mesh.geometry?.attributes?.color)
        const hasLD = Boolean(mesh.geometry?.attributes?._lookdev)

        if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
          mesh.morphTargetInfluences.fill(0)
          morphMeshes.push(mesh)
        }

        const origMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
        const isSkinMesh = origMat?.name === 'FetumojiSkin'

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => upgradeToPhysical(m, hasVC, hasLD))
        } else if (mesh.material) {
          mesh.material = upgradeToPhysical(mesh.material, hasVC, hasLD)
        }

        if (isSkinMesh && hasVC && mesh.geometry.attributes.position) {
          const colAttr = mesh.geometry.attributes.color
          const posAttr = mesh.geometry.attributes.position
          const n = posAttr.count
          const baseColors = new Float32Array(n * 3)
          const blushMask = new Float32Array(n)
          const floatColors = new Float32Array(n * 3)

          for (let i = 0; i < n; i++) {
            const r = colAttr.getX(i)
            const g = colAttr.getY(i)
            const b = colAttr.getZ(i)
            baseColors[i * 3] = r
            baseColors[i * 3 + 1] = g
            baseColors[i * 3 + 2] = b
            floatColors[i * 3] = r
            floatColors[i * 3 + 1] = g
            floatColors[i * 3 + 2] = b

            const px = posAttr.getX(i)
            const py = posAttr.getY(i)
            const pz = posAttr.getZ(i)
            if (pz > 0.34) {
              let w = 0
              for (const side of [-1, 1]) {
                const dx = (px - side * 0.41) / 0.27
                const dy = (py - -0.4) / 0.145
                const dz = (pz - 0.79) / 0.32
                const d2 = dx * dx + dy * dy + dz * dz
                if (d2 < 3.8) {
                  w += Math.exp(-d2 * 1.25)
                }
              }
              blushMask[i] = Math.min(1, w)
            }
          }
          mesh.geometry.setAttribute('color', new THREE.BufferAttribute(floatColors, 3))
          skinBlushTargets.push({ geo: mesh.geometry, baseColors, blushMask })
        }
      }
    })

    return { morphMeshes, skinBlushTargets, eyeLeft, eyeRight, materials }
  }, [headScene, skinNormalMap, skinMicroMaps, tongueBump])

  // Prepare bespoke Blender-sculpted accessories with UNIQUE PROCEDURAL PBR MATERIAL TEXTURES!
  const accRefs = useMemo(() => {
    const groups: Record<string, THREE.Object3D> = {}
    const danglers: THREE.Object3D[] = []
    const materials: Record<string, THREE.MeshPhysicalMaterial> = {}

    const beanieMat = new THREE.MeshPhysicalMaterial({
      name: 'AccBeanieMat',
      color: new THREE.Color('#007aff'),
      map: accTextures.knit.map,
      bumpMap: accTextures.knit.bumpMap,
      bumpScale: 0.028,
      roughnessMap: accTextures.knit.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
      clearcoat: 0.0,
      sheen: 0.95,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color('#ffffff'),
    })
    materials['AccBeanieMat'] = beanieMat

    const marbleMat = new THREE.MeshPhysicalMaterial({
      name: 'AccMarbleInlay',
      color: new THREE.Color('#ffffff'),
      map: accTextures.marble.map,
      bumpMap: accTextures.marble.bumpMap,
      bumpScale: 0.0035,
      roughnessMap: accTextures.marble.roughnessMap,
      roughness: 0.22,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      iridescence: 0.78,
      iridescenceIOR: 1.38,
      envMapIntensity: 1.35,
    })
    materials['AccMarbleInlay'] = marbleMat

    const bucketMat = new THREE.MeshPhysicalMaterial({
      name: 'AccBucketMat',
      color: new THREE.Color('#3b5b8c'),
      map: accTextures.denim.map,
      bumpMap: accTextures.denim.bumpMap,
      bumpScale: 0.012,
      roughness: 0.88,
      metalness: 0.0,
      clearcoat: 0.0,
      sheen: 0.45,
      sheenRoughness: 0.75,
    })
    materials['AccBucketMat'] = bucketMat

    const gemMat = new THREE.MeshPhysicalMaterial({
      name: 'AccCrystalGem',
      color: new THREE.Color('#ffffff'),
      roughness: 0.02,
      metalness: 0.14,
      ior: 2.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.01,
      iridescence: 0.92,
      iridescenceIOR: 1.5,
      envMapIntensity: 1.9,
    })
    materials['AccCrystalGem'] = gemMat

    accScene.traverse((obj) => {
      if (obj.name.startsWith('Acc_')) {
        groups[obj.name] = obj
      }
      if (
        obj.name.startsWith('EarHoop') ||
        obj.name.startsWith('EditorialDiscInlay') ||
        obj.name.startsWith('EditorialDiscRim')
      ) {
        danglers.push(obj)
      }
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh
        mesh.castShadow = true
        mesh.receiveShadow = true

        if (mesh.name === 'CrestBeanie' || mesh.name === 'BeaniePom') {
          mesh.material = beanieMat
          return
        }
        if (mesh.name.startsWith('EditorialDiscInlay')) {
          mesh.material = marbleMat
          return
        }
        if (mesh.name === 'BucketHat') {
          mesh.material = bucketMat
          return
        }

        const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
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
            if (m.name === 'AccLensClear') {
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
            } else if (m.name === 'AccCushion') {
              phys.color.set('#1e2028')
              phys.bumpMap = accTextures.mesh.bumpMap ?? null
              phys.bumpScale = 0.008
              phys.roughness = 0.86
              phys.metalness = 0.0
              phys.clearcoat = 0.0
              phys.sheen = 0.52
            } else if (m.name === 'AccGold') {
              phys.color.set('#f5be3b')
              phys.bumpMap = accTextures.metal.bumpMap ?? null
              phys.bumpScale = 0.0035
              phys.roughnessMap = accTextures.metal.roughnessMap ?? null
              phys.metalness = 0.96
              phys.roughness = 0.26
              phys.clearcoat = 0.8
            } else if (m.name === 'AccMetalAccent') {
              phys.color.set('#e2e6ee')
              phys.bumpMap = accTextures.metal.bumpMap ?? null
              phys.bumpScale = 0.003
              phys.metalness = 0.96
              phys.roughness = 0.18
            } else if (m.name === 'AccPearl') {
              phys.color.set('#ffffff')
              phys.roughness = 0.08
              phys.clearcoat = 1.0
              phys.iridescence = 0.55
            } else if (m.name === 'AccCrystalGem') {
              materials[m.name] = gemMat
              mesh.material = gemMat
              return
            } else if (m.name === 'AccPatchBase') {
              phys.color.set('#f4c6a8')
              phys.map = accTextures.bandage.map ?? null
              phys.bumpMap = accTextures.bandage.bumpMap ?? null
              phys.bumpScale = 0.008
              phys.roughness = 0.84
              phys.metalness = 0.0
              phys.clearcoat = 0.04
              phys.sheen = 0.35
            } else if (m.name === 'AccPatchPad') {
              phys.color.set('#fff6f0')
              phys.bumpMap = accTextures.mesh.bumpMap ?? null
              phys.bumpScale = 0.004
              phys.roughness = 0.88
              phys.metalness = 0.0
              phys.clearcoat = 0.0
            } else if (m.name === 'AccHeadPrimary') {
              phys.bumpMap = accTextures.metal.bumpMap ?? null
              phys.bumpScale = 0.0035
              phys.roughnessMap = accTextures.metal.roughnessMap ?? null
            }
            materials[m.name] = phys
          }
          mesh.material = materials[m.name]
        }
      }
    })

    return { groups, danglers, materials }
  }, [accScene, accTextures])

  // Apply vertex-driven glitch-free rosy skin blush whenever blushIntensity changes!
  useEffect(() => {
    const strength = config.blushIntensity
    const targetR = 1.0
    const targetG = 0.16
    const targetB = 0.22
    for (const target of headRefs.skinBlushTargets) {
      const colAttr = target.geo.attributes.color as THREE.BufferAttribute
      const arr = colAttr.array as Float32Array
      const base = target.baseColors
      const mask = target.blushMask
      for (let i = 0; i < mask.length; i++) {
        const m = Math.min(1, Math.pow(mask[i], 0.85) * strength * 0.85)
        const idx = i * 3
        if (m > 0.001) {
          arr[idx] = Math.min(1, base[idx] * (1 - m + m * targetR))
          arr[idx + 1] = base[idx + 1] * (1 - m + m * targetG)
          arr[idx + 2] = base[idx + 2] * (1 - m + m * targetB)
        } else {
          arr[idx] = base[idx]
          arr[idx + 1] = base[idx + 1]
          arr[idx + 2] = base[idx + 2]
        }
      }
      colAttr.needsUpdate = true
    }
  }, [config.blushIntensity, headRefs])

  // Apply skin finish, micro-normal relief, & unique textured accessory finishes/visibility!
  useEffect(() => {
    const skin = headRefs.materials['FetumojiSkin']
    if (skin) {
      skin.color.set(config.skinColor)
      const ns = config.skinNormalScale * 0.32
      skin.normalScale.set(ns, ns)

      if (config.skinFinish === 'clay') {
        skin.roughness = 0.64
        skin.metalness = 0.0
        skin.clearcoat = 0.06
        skin.sheen = 0.72
      } else if (config.skinFinish === 'porcelain') {
        skin.roughness = 0.36
        skin.metalness = 0.02
        skin.clearcoat = 0.28
        skin.sheen = 0.52
      } else if (config.skinFinish === 'glossy') {
        skin.roughness = 0.16
        skin.metalness = 0.06
        skin.clearcoat = 0.94
        skin.clearcoatRoughness = 0.07
        skin.sheen = 0.12
      } else if (config.skinFinish === 'chrome') {
        skin.roughness = 0.14
        skin.metalness = 0.92
        skin.clearcoat = 0.55
        skin.sheen = 0.0
      }
      skin.needsUpdate = true
    }

    const visMap: Record<string, boolean> = {
      Acc_GlassesRound: config.eyewear === 'round',
      Acc_Shades: config.eyewear === 'shades',
      Acc_StarShades: config.eyewear === 'starShades',
      Acc_Visor: config.eyewear === 'visor',
      Acc_NosePatch: config.eyewear === 'nosePatch',
      Acc_FaceGems: config.eyewear === 'faceGems',
      Acc_Headphones: config.headwear === 'headphones',
      Acc_Crown: config.headwear === 'crown',
      Acc_Beanie: config.headwear === 'beanie',
      Acc_BucketHat: config.headwear === 'bucketHat',
      Acc_Halo: config.headwear === 'halo',
      Acc_EarStuds: config.earrings === 'studs',
      Acc_EarHoops: config.earrings === 'hoops' || config.earrings === 'hoopsRings',
      Acc_EditorialDiscs: config.earrings === 'discs' || config.earrings === 'discsRings',
      Acc_CrestRings:
        config.earrings === 'crestRings' ||
        config.earrings === 'hoopsRings' ||
        config.earrings === 'discsRings',
    }
    for (const [name, obj] of Object.entries(accRefs.groups)) {
      obj.visible = Boolean(visMap[name])
    }

    const frameMat = accRefs.materials['AccPrimaryMat']
    if (frameMat) {
      frameMat.color.set(config.eyewearColor)
      if (config.eyewear === 'visor') {
        frameMat.map = null
        frameMat.bumpMap = accTextures.metal.bumpMap ?? null
        frameMat.roughnessMap = null
        frameMat.transparent = true
        frameMat.opacity = 0.82
        frameMat.emissive.set(config.eyewearColor)
        frameMat.emissiveIntensity = 0.32
        frameMat.roughness = 0.06
        frameMat.metalness = 0.55
        frameMat.iridescence = 0.85
      } else if (config.eyewear === 'shades') {
        frameMat.map = accTextures.acetate.map ?? null
        frameMat.roughnessMap = accTextures.acetate.roughnessMap ?? null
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
        frameMat.bumpMap = accTextures.metal.bumpMap ?? null
        frameMat.roughnessMap = accTextures.metal.roughnessMap ?? null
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
    if (patchMat && config.eyewear === 'nosePatch') {
      patchMat.color.set(config.eyewearColor === '#1d1d1f' ? '#f4c6a8' : config.eyewearColor)
      patchMat.needsUpdate = true
    }

    const beanieMat = accRefs.materials['AccBeanieMat']
    if (beanieMat) {
      beanieMat.color.set(config.headwearColor)
      beanieMat.needsUpdate = true
    }

    const bucketMat = accRefs.materials['AccBucketMat']
    if (bucketMat) {
      bucketMat.color.set(config.headwearColor)
      bucketMat.needsUpdate = true
    }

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
  }, [
    config.skinColor,
    config.skinFinish,
    config.skinNormalScale,
    config.eyewear,
    config.eyewearColor,
    config.headwear,
    config.headwearColor,
    config.earrings,
    headRefs,
    accRefs,
    accTextures,
  ])

  // Crisp spring-settled expression playback + frictional tattoo surface glide + earring pendulum physics!
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.035)

    // Hide/restore tattoo gizmo cleanly right before & after PNG exports
    if (suppressGizmoRef.current !== lastGizmoSuppressedRef.current) {
      lastGizmoSuppressedRef.current = suppressGizmoRef.current
      renderTattooAtlas(faceArtMaps, tattoosRef.current, {
        activeId: selectedIdRef.current,
        hoveredId: hoveredTattooIdRef.current,
        showGizmo: !suppressGizmoRef.current && isTattooTabRef.current,
      })
    }

    // 1. Tactile weighted friction physics while dragging/coasting a tattoo over the 3D skin!
    const drag = dragRef.current
    if (drag && (drag.active || drag.coasting)) {
      // Viscous critically-damped surface friction (smooth glide with tactile resistance, zero jitter!)
      const stiffness = 135
      const damping = 23.5
      const fU = (drag.targetU - drag.curU) * stiffness - drag.velU * damping
      const fV = (drag.targetV - drag.curV) * stiffness - drag.velV * damping
      drag.velU += fU * dt
      drag.velV += fV * dt
      const prevU = drag.curU
      const prevV = drag.curV
      drag.curU = THREE.MathUtils.clamp(drag.curU + drag.velU * dt, 0.08, 0.92)
      drag.curV = THREE.MathUtils.clamp(drag.curV + drag.velV * dt, 0.08, 0.9)

      const moved = Math.hypot(drag.curU - prevU, drag.curV - prevV)
      if (moved > 0.00025 || drag.active) {
        renderTattooAtlas(faceArtMaps, tattoosRef.current, {
          activeId: drag.id,
          hoveredId: drag.id,
          showGizmo: !suppressGizmoRef.current,
          dragOverride: { id: drag.id, u: drag.curU, v: drag.curV },
        })
      }

      if (
        drag.coasting &&
        Math.hypot(drag.targetU - drag.curU, drag.targetV - drag.curV) < 0.0006 &&
        Math.hypot(drag.velU, drag.velV) < 0.004
      ) {
        drag.coasting = false
        dragRef.current = null
        renderTattooAtlas(faceArtMaps, tattoosRef.current, {
          activeId: selectedIdRef.current,
          hoveredId: hoveredTattooIdRef.current,
          showGizmo: !suppressGizmoRef.current && isTattooTabRef.current,
        })
      }
    }

    const activeShapes = isLive ? liveShapesRef.current : manualShapes

    const closedSum =
      (activeShapes['eyeBlinkLeft'] ?? 0) +
      (activeShapes['eyeBlinkRight'] ?? 0) +
      (activeShapes['eyeHappyLeft'] ?? 0) +
      (activeShapes['eyeHappyRight'] ?? 0) +
      (activeShapes['eyeSleepyLeft'] ?? 0) +
      (activeShapes['eyeSleepyRight'] ?? 0)

    const eyesOpen = closedSum < 0.25 && (activeShapes['eyeWideLeft'] ?? 0) < 0.75
    if (!isLive && eyesOpen) {
      blinkTimerRef.current -= dt
      if (blinkTimerRef.current <= 0) {
        blinkAmountRef.current = 1
        blinkTimerRef.current = 3.6 + Math.random() * 3.2
      }
      if (blinkAmountRef.current > 0) {
        blinkAmountRef.current = Math.max(0, blinkAmountRef.current - dt * 11.0)
      }
    } else {
      blinkAmountRef.current = 0
    }

    const targetLashBoost = Math.min(1, Math.max(closedSum * 0.55, blinkAmountRef.current * 0.7))
    skinShaderUniforms.current.uLashCreaseBoost.value = THREE.MathUtils.lerp(
      skinShaderUniforms.current.uLashCreaseBoost.value,
      targetLashBoost,
      Math.min(1, dt * 14)
    )

    const springs = morphSpringsRef.current
    const stiffness = isLive ? 220 : 175
    const damping = isLive ? 26 : 16.5

    const seen = new Set<string>()
    for (const mesh of headRefs.morphMeshes) {
      if (!mesh.morphTargetDictionary || !mesh.morphTargetInfluences) continue
      const dict = mesh.morphTargetDictionary
      const inf = mesh.morphTargetInfluences
      for (const [name, idx] of Object.entries(dict)) {
        let target = activeShapes[name] ?? 0
        if (!isLive && (name === 'eyeBlinkLeft' || name === 'eyeBlinkRight')) {
          target = Math.max(target, blinkAmountRef.current)
        }
        if (name === 'jawOpen') {
          const tOut = activeShapes['tongueOut'] ?? 0
          if (tOut > 0.05) {
            target = Math.max(target, tOut * 0.62)
          }
        }
        target = THREE.MathUtils.clamp(target, 0, 1)

        if (!seen.has(name)) {
          seen.add(name)
          if (!springs[name]) springs[name] = { val: 0, vel: 0 }
          stepSpring(springs[name], target, stiffness, damping, dt)
        }
        inf[idx] = THREE.MathUtils.clamp(springs[name].val, 0, 1.06)
      }
    }

    if (headGroupRef.current) {
      headGroupRef.current.position.y = 0

      const targetPitch = isLive ? liveHeadRef.current.pitch : manualHead.pitch
      const targetYaw = isLive ? liveHeadRef.current.yaw : manualHead.yaw
      const targetRoll = isLive ? liveHeadRef.current.roll : manualHead.roll

      const hStiff = isLive ? 180 : 145
      const hDamp = isLive ? 24 : 17.5
      const rx = stepSpring(pitchSpring.current, targetPitch, hStiff, hDamp, dt)
      const ry = stepSpring(yawSpring.current, targetYaw, hStiff, hDamp, dt)
      const rz = stepSpring(rollSpring.current, targetRoll, hStiff, hDamp, dt)
      headGroupRef.current.rotation.set(rx, ry, rz)

      const dvx = (rx - prevHeadRotRef.current.x) / Math.max(0.004, dt)
      const dvy = (ry - prevHeadRotRef.current.y) / Math.max(0.004, dt)
      const dvz = (rz - prevHeadRotRef.current.z) / Math.max(0.004, dt)
      prevHeadRotRef.current = { x: rx, y: ry, z: rz }

      const hasDanglers =
        config.earrings === 'hoops' ||
        config.earrings === 'hoopsRings' ||
        config.earrings === 'discs' ||
        config.earrings === 'discsRings'

      if (accRefs.danglers.length > 0 && hasDanglers) {
        hoopZSpring.current.vel += THREE.MathUtils.clamp(-dvz * 0.45 - dvy * 0.35, -4, 4) * dt * 16
        hoopXSpring.current.vel += THREE.MathUtils.clamp(-dvx * 0.45, -4, 4) * dt * 16
        const hz = THREE.MathUtils.clamp(stepSpring(hoopZSpring.current, -rz * 0.5, 80, 6.5, dt), -0.42, 0.42)
        const hx = THREE.MathUtils.clamp(stepSpring(hoopXSpring.current, -rx * 0.4, 80, 6.5, dt), -0.32, 0.32)
        for (const d of accRefs.danglers) {
          d.rotation.z = hz
          d.rotation.x = hx
        }
      }

      const sy = THREE.MathUtils.clamp(stepSpring(squashSpring.current, 1.0, 170, 15.5, dt), 0.93, 1.07)
      const sxz = 1.0 / Math.sqrt(sy)
      headGroupRef.current.scale.set(sxz, sy, sxz)
    }

    const gazeX = isLive
      ? liveHeadRef.current.gazeX
      : THREE.MathUtils.clamp(manualHead.gazeX, -1, 1)
    const gazeY = isLive
      ? liveHeadRef.current.gazeY
      : THREE.MathUtils.clamp(manualHead.gazeY, -1, 1)

    for (const eye of [headRefs.eyeLeft, headRefs.eyeRight]) {
      if (eye) {
        const eObj = eye as THREE.Object3D
        eObj.rotation.y = THREE.MathUtils.lerp(eObj.rotation.y, gazeX * 0.28, Math.min(1, dt * 14))
        eObj.rotation.x = THREE.MathUtils.lerp(eObj.rotation.x, -gazeY * 0.22, Math.min(1, dt * 14))
      }
    }
  })

  return (
    <group ref={headGroupRef} position={[0, 0, 0]}>
      <primitive
        object={headScene}
        onPointerDown={handleHeadPointerDown}
        onPointerMove={handleHeadPointerMove}
        onPointerOut={handleHeadPointerOut}
      />
      <primitive object={accScene} />
      <AnimeFxProps
        fxType={fxType}
        visible={config.showAnimeFx && !isLive}
        triggerCount={presetTriggerCount}
      />
    </group>
  )
}

useGLTF.preload('/models/fetumoji_head.glb', '/draco/')
useGLTF.preload('/models/fetumoji_accessories.glb', '/draco/')
