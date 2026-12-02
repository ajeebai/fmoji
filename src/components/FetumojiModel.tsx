import { EDITION_HEADWEAR, EDITION_EYEWEAR, EDITION_JEWELRY } from '../wardrobeCatalog'
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useGLTF, useTexture } from '@react-three/drei'
import * as THREE from 'three'
import {
  AnimeFxType,
  BlendshapeMap,
  CartoonAnimStyle,
  HeadTransform,
  MemojiConfig,
  TattooAnchor,
  SceneCaptureState,
} from '../types'
import {
  createAcetateTextures,
  createAcousticMeshTextures,
  createBandageTextures,
  createBandanaPrint,
  createBrushedMetalTextures,
  createWoolFiberTextures,
  createMarblePearlTextures,
  deriveSkinMicroMapsFromNormal,
} from '../utils/proceduralTextures'
import { createTattooAtlas } from '../utils/faceArtCanvas'
import { createTattooUniforms, tattooShaderColor, tattooShaderUniforms } from '../utils/surfaceTattoos'
import { useSurfaceTattoos } from '../hooks/useSurfaceTattoos'
import { isSpeechChannel, REST_SEAL } from '../speech/visemes'
import type { SpeechDrive } from '../speech/visemes'
import { AnimeFxProps } from './AnimeFxProps'
import { BubbleGum } from './BubbleGum'
import { Butterfly } from './Butterfly'
import { Cigar } from './Cigar'
import { IdeaBulb } from './IdeaBulb'
import { PowerAura } from './PowerAura'
import { BUBBLE_DURATION, createBubbleActing, sampleBubble } from './accessoryActing'
import type { ButterflyActing, CigarActing } from './accessoryActing'

const HEAD_MODEL_URL = '/models/fetumoji_head.glb?v=29'
export const ACCESSORIES_MODEL_URL = '/models/fetumoji_accessories.glb?v=41'

interface FetumojiModelProps {
  config: MemojiConfig
  manualShapes: BlendshapeMap
  manualHead: HeadTransform
  animStyle: CartoonAnimStyle
  fxType: AnimeFxType
  presetTriggerCount: number
  bubbleTriggerCount: number
  isLive: boolean
  speechRef: React.MutableRefObject<SpeechDrive | null>
  liveShapesRef: React.MutableRefObject<BlendshapeMap>
  liveHeadRef: React.MutableRefObject<HeadTransform>
  selectedTattooId: string | null
  isTattooTab: boolean
  onSelectTattoo: (id: string | null) => void
  onMoveTattoo: (id: string, anchor: TattooAnchor) => void
  tattooInteraction: boolean
  onShuffle?: () => void
  captureRef: React.MutableRefObject<SceneCaptureState>
}

interface Spring1D {
  val: number
  vel: number
}

type FaceFit = { skin: number; patch: number; gems: number; brow: number }

const FOCUSED_ANGER: BlendshapeMap = {
  browDownLeft: 0.98, browDownRight: 0.93, eyeSquintLeft: 0.62, eyeSquintRight: 0.60,
  noseSneerLeft: 0.56, noseSneerRight: 0.39, mouthFrownLeft: 0.46, mouthFrownRight: 0.52,
  jawOpen: 0.05, speechSeal: 0.78,
}

type RigidSkinAnchor = {
  object: THREE.Object3D
  pivot: THREE.Vector3
  fit?: FaceFit
  supports: { mesh: THREE.Mesh; index: number }[]
  poses: { name: string; shift: THREE.Vector3; rotation: THREE.Quaternion }[]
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
  bubbleTriggerCount,
  isLive,
  speechRef,
  liveShapesRef,
  liveHeadRef,
  selectedTattooId,
  isTattooTab,
  onSelectTattoo,
  onMoveTattoo,
  tattooInteraction,
  onShuffle,
  captureRef,
}: FetumojiModelProps) {
  const { scene: headScene } = useGLTF(HEAD_MODEL_URL, '/draco/')
  const { scene: accScene } = useGLTF(ACCESSORIES_MODEL_URL, '/draco/')
  const skinNormalMap = useTexture('/textures/micro_normal.jpg')

  const headGroupRef = useRef<THREE.Group>(null)
  const gumInflation = useRef(0)
  const bubbleMotion = useRef({ equipped: false, trigger: bubbleTriggerCount, pending: false, time: BUBBLE_DURATION })
  const bubbleActing = useMemo(createBubbleActing, [])
  const cigarActing = useRef<CigarActing>({ visible: false, grip: 0, draw: 0, exhale: 0 })
  const cigarTime = useRef(0)
  const butterflyActing = useRef<ButterflyActing>({ position: new THREE.Vector3(), attention: 0 })
  const butterflyFocus = useRef(0)
  const ideaNotice = useRef(0)
  const auraCharge = useRef(0)
  const devilClock = useRef(0)
  const glance = useMemo(() => new THREE.Vector3(), [])
  const keyMotion = useRef({ equipped: false, speaking: false, trigger: -1, angle: 0, goal: 0 })
  const blinkTimerRef = useRef(3.2)
  const blinkAmountRef = useRef(0)

  const tattooAtlas = useMemo(createTattooAtlas, [])
  useEffect(() => () => tattooAtlas.texture.dispose(), [tattooAtlas])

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
      knit: createWoolFiberTextures(),
      metal: createBrushedMetalTextures(),
      acetate: createAcetateTextures(),
      mesh: createAcousticMeshTextures(),
      bandage: createBandageTextures(),
      bandana: createBandanaPrint(),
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

  const tattooUniforms = useMemo(createTattooUniforms, [])

  const skinShaderUniforms = useRef({
    uSssStrength: { value: config.sssStrength },
    uSssTint: { value: new THREE.Color('#ff6b8b') },
    uLashCreaseBoost: { value: 0.0 },
    uMicroMix: { value: config.skinNormalScale },
    uDollBlush: { value: 0 },
    uTattooMap: { value: tattooAtlas.texture },
  })

  // Crisp 2nd-order damped spring states (pop into pose on change, then settle 100% still!)
  const pitchSpring = useRef<Spring1D>({ val: 0, vel: 0 })
  const yawSpring = useRef<Spring1D>({ val: 0, vel: 0 })
  const rollSpring = useRef<Spring1D>({ val: 0, vel: 0 })
  const squashSpring = useRef<Spring1D>({ val: 1, vel: 0 })
  const morphSpringsRef = useRef<Record<string, Spring1D>>({})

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
    let eyeLeft: THREE.Object3D | null = null
    let eyeRight: THREE.Object3D | null = null
    let skin: THREE.Mesh | null = null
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

        // Use the resting skin coordinates so blush and tattoos follow the morphs.
        if (hasLookDevAttr) {
          phys.customProgramCacheKey = () => 'fetumoji-skin-expression-blush'
          phys.onBeforeCompile = (shader) => {
            shader.uniforms.uSssStrength = skinShaderUniforms.current.uSssStrength
            shader.uniforms.uSssTint = skinShaderUniforms.current.uSssTint
            shader.uniforms.uLashCreaseBoost = skinShaderUniforms.current.uLashCreaseBoost
            shader.uniforms.uMicroMix = skinShaderUniforms.current.uMicroMix
            shader.uniforms.uDollBlush = skinShaderUniforms.current.uDollBlush
            shader.uniforms.uTattooMap = skinShaderUniforms.current.uTattooMap
            Object.assign(shader.uniforms, tattooUniforms)

            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                `#include <common>
                attribute vec3 _lookdev;
                varying vec3 vLookDev;
                varying vec3 vBasisPos;
                varying vec3 vBasisNormal;
                varying vec3 vWorldPosSss;
                varying vec3 vWorldNormSss;`
              )
              .replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                vLookDev = _lookdev;
                vBasisPos = position;
                vBasisNormal = normal;`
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
                uniform float uDollBlush;
                ${tattooShaderUniforms}
                varying vec3 vLookDev;
                varying vec3 vBasisPos;
                varying vec3 vBasisNormal;
                varying vec3 vWorldPosSss;
                varying vec3 vWorldNormSss;`
              )
              .replace(
                '#include <color_fragment>',
                `#include <color_fragment>
                vec3 cheek = vec3( abs( vBasisPos.x ), vBasisPos.yz );
                vec3 watercolor = ( cheek - vec3( 0.43, -0.39, 0.79 ) ) / vec3( 0.245, 0.145, 0.30 );
                vec3 doll = ( cheek - vec3( 0.40, -0.37, 0.79 ) ) / vec3( 0.175, 0.11, 0.24 );
                float wash = exp( -dot( watercolor, watercolor ) * 1.25 ) * 0.30;
                float flush = exp( -dot( doll, doll ) ) * 0.58;
                float cheekMask = smoothstep( 0.19, 0.31, cheek.x ) * smoothstep( 0.34, 0.59, cheek.z );
                float blush = mix( wash, flush, uDollBlush ) * cheekMask;
                vec3 rose = mix( vec3( 1.0, 0.32, 0.42 ), vec3( 1.0, 0.23, 0.37 ), uDollBlush );
                diffuseColor.rgb *= mix( vec3( 1.0 ), rose, blush );

                ${tattooShaderColor}

                // Eyelid crease depth around sockets and closed eyelids.
                float lashDim = 1.0 - vLookDev.b * (0.085 + uLashCreaseBoost * 0.30);
                diffuseColor.rgb *= vec3( lashDim, lashDim * 0.96, lashDim * 0.98 );`
              )
              .replace(
                '#include <roughnessmap_fragment>',
                `#include <roughnessmap_fragment>
                roughnessFactor = mix( roughness, roughnessFactor, clamp( uMicroMix * 1.35, 0.15, 1.0 ) );
                roughnessFactor = clamp( roughnessFactor * mix( 0.68, 1.26, vLookDev.g ), 0.05, 0.98 );`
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
                }`
              )
          }
        }
      } else if (orig.name === 'BlackAnimojiEye') {
        phys.vertexColors = false
        phys.color.set('#090a11')
        phys.roughness = 0.164
        phys.metalness = 0.02
        phys.ior = 1.54
        phys.clearcoat = 1.0
        phys.clearcoatRoughness = 0.067
        phys.envMapIntensity = 1.02
        phys.customProgramCacheKey = () => 'fetumoji-eye-iris-cornea'
        phys.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader.replace('#include <common>',
            '#include <common>\nvarying vec3 eyeLocal;').replace('#include <begin_vertex>',
            '#include <begin_vertex>\neyeLocal = position;')
          shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
            '#include <common>\nvarying vec3 eyeLocal;').replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            vec3 gazeSurface = normalize(eyeLocal * vec3(1.05, 1.12, 0.86));
            float irisRadius = length(gazeSurface.xy - vec2(0.0, 0.014));
            float azimuth = atan(gazeSurface.y, gazeSurface.x);
            float iris = smoothstep(0.295, 0.420, irisRadius) *
              (1.0 - smoothstep(0.72, 0.82, irisRadius)) * smoothstep(0.10, 0.52, gazeSurface.z);
            float fibres = 0.75 + 0.14 * sin(66.0 * azimuth + 7.0 * irisRadius) +
              0.10 * sin(43.0 * azimuth - irisRadius * 17.0);
            float lowerIris = 0.58 + 0.42 * smoothstep(0.03, 0.60, -gazeSurface.y);
            diffuseColor.rgb += vec3(0.014, 0.021, 0.033) * iris * fibres * lowerIris;
            diffuseColor.rgb *= mix(0.48, 1.0, smoothstep(0.30, 0.49, irisRadius));`
          ).replace(
            '#include <lights_fragment_maps>',
            `#include <lights_fragment_maps>
            radiance *= mix(0.24, 0.91, smoothstep(0.88, 4.6, max(radiance.r, max(radiance.g, radiance.b))));
            #ifdef USE_CLEARCOAT
              clearcoatRadiance *= mix( 0.16, 1.0, smoothstep( 1.05, 4.8, max( clearcoatRadiance.r,
                max( clearcoatRadiance.g, clearcoatRadiance.b ) ) ) );
            #endif`
          )
        }
      } else if (orig.name === 'MouthInterior') {
        phys.color.set('#ffffff')
        phys.roughness = 0.96
        phys.metalness = 0.0
        phys.clearcoat = 0.0
        phys.specularIntensity = 0.0
        phys.envMapIntensity = 0.0
        phys.side = THREE.FrontSide
      } else if (orig.name === 'MouthVoidMat') {
        phys.vertexColors = false
        phys.color.set('#090205')
        phys.roughness = 0.98
        phys.metalness = 0.0
        phys.clearcoat = 0.0
        phys.specularIntensity = 0.0
        phys.envMapIntensity = 0.0
        phys.side = THREE.DoubleSide
      } else if (orig.name === 'TongueMat') {
        phys.color.set('#df5a73')
        phys.roughness = 0.41
        phys.clearcoat = 0.23
        phys.clearcoatRoughness = 0.25
        phys.specularIntensity = 0.57
        phys.sheen = 0.4
        phys.sheenColor = new THREE.Color('#ffacc0')
        phys.bumpMap = tongueBump
        phys.bumpScale = 0.0034
      } else if (orig.name === 'TeethMat') {
        phys.color.set('#f7f2eb')
        phys.roughness = 0.30
        phys.clearcoat = 0.26
        phys.clearcoatRoughness = 0.20
        phys.envMapIntensity = 0.75
      } else if (orig.name === 'GumMat') {
        phys.color.set('#9e2b44')
        phys.roughness = 0.26
        phys.clearcoat = 0.72
        phys.clearcoatRoughness = 0.16
      } else if (orig.name === 'LowerGumMat') {
        phys.color.set('#300b14')
        phys.roughness = 0.80
        phys.clearcoat = 0.0
        phys.specularIntensity = 0.05
        phys.envMapIntensity = 0.10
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

        if (isSkinMesh) skin = mesh
      }
    })

    return { morphMeshes, eyeLeft, eyeRight, materials, skin }
  }, [headScene, skinNormalMap, skinMicroMaps, tongueBump, tattooUniforms])

  const tattooHandlers = useSurfaceTattoos({
    skin: headRefs.skin,
    atlas: tattooAtlas,
    tattoos: config.tattoos,
    uniforms: tattooUniforms,
    selectedId: selectedTattooId,
    editing: isTattooTab,
    enabled: tattooInteraction,
    captureRef,
    onSelect: onSelectTattoo,
    onMove: onMoveTattoo,
  })

  // Prepare bespoke Blender-sculpted accessories with UNIQUE PROCEDURAL PBR MATERIAL TEXTURES!
  const capMotion = useRef({ headwear: config.headwear, val: 0, vel: 0 })
  const accRefs = useMemo(() => {
    const groups: Record<string, THREE.Object3D> = {}
    const pendulums: { pivot: THREE.Object3D; frequency: number; limit: number; pitch: Spring1D; roll: Spring1D }[] = []
    const morphMeshes: { mesh: THREE.Mesh; weights: [string, number][] }[] = []
    const softCrowns: { mesh: THREE.Mesh; index: number }[] = []
    const skinAnchors: RigidSkinAnchor[] = []
    const materials: Record<string, THREE.MeshPhysicalMaterial> = {}

    const beanieMat = new THREE.MeshPhysicalMaterial({
      name: 'AccBeanieMat',
      color: new THREE.Color('#007aff'),
      map: accTextures.knit.map,
      bumpMap: accTextures.knit.bumpMap,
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
      if (obj.parent?.name === 'AccessoriesRoot' && obj.name.startsWith('Acc_')) {
        groups[obj.name] = obj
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
          mesh.material = beanieMat
          return
        }
        if (m?.name === 'AccBeanieHem') {
          mesh.material = beanieBinding
          return
        }
        if (mesh.name.startsWith('EditorialDiscInlay')) {
          mesh.material = marbleMat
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
                phys.map = accTextures.bandana.map ?? null
                phys.bumpMap = accTextures.mesh.bumpMap ?? null
                phys.bumpScale = 0.005
                phys.side = THREE.DoubleSide
              } else if (m.name === 'Acc_DevilEyes') {
                phys.emissive.set('#ff071d')
                phys.emissiveIntensity = 0.85
              } else if (m.name === 'Acc_PiratePatchFrame') {
                phys.bumpMap = accTextures.bandage.bumpMap ?? null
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
            } else if (m.name === 'AccNosePad') {
              phys.color.set('#e0e5e7')
              phys.transparent = true
              phys.opacity = 0.45
              phys.depthWrite = false
              phys.roughness = 0.52
              phys.metalness = 0
              phys.clearcoat = 0.18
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

    return {
      groups, pendulums, materials, morphMeshes, skinAnchors, softCrowns,
      windKey: accScene.getObjectByName('WindUpKeyPivot'),
      devilBody: accScene.getObjectByName('DevilBodyPivot'),
      devilTail: accScene.getObjectByName('DevilTailPivot'),
      rotation: new THREE.Quaternion(), offset: new THREE.Vector3(),
    }
  }, [accScene, accTextures])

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
        skin.roughness = 0.43
        skin.metalness = 0.02
        skin.clearcoat = 0.19
        skin.clearcoatRoughness = 0.30
        skin.sheen = 0.47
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
      Acc_Browline: config.eyewear === 'browline',
      Acc_Shades: config.eyewear === 'shades',
      Acc_StarShades: config.eyewear === 'starShades',
      Acc_Visor: config.eyewear === 'visor',
      Acc_PiratePatch: config.eyewear === 'piratePatch',
      Acc_Scouter: config.eyewear === 'scouter',
      Acc_Vandal: config.vandalMask,
      Acc_NosePatch: config.nosePatch,
      Acc_FaceGems: config.faceGems,
      Acc_BrowBar: config.browBar,
      Acc_Headphones: config.earbuds,
      Acc_WindUpKey: config.headwear === 'windUpKey',
      Acc_Crown: config.headwear === 'crown',
      Acc_Beanie: config.headwear === 'beanie',
      Acc_Halo: config.headwear === 'halo',
      Acc_PerchDevil: config.headwear === 'perchDevil',
      Acc_EarStuds: config.earrings === 'studs',
      Acc_EarCuffs: config.earrings === 'earCuffs',
      Acc_EarHoops: config.earrings === 'hoops',
      Acc_EditorialDiscs: config.earrings === 'discs',
      Acc_CrestRings: config.earrings === 'crestRings',
    }
    for (const [catalog, selected] of [
      [EDITION_HEADWEAR, config.headwear],
      [EDITION_EYEWEAR, config.eyewear],
      [EDITION_JEWELRY, config.earrings],
    ] as const) {
      for (const item of catalog) visMap[item.product[0]] = selected === item.id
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
  }, [
    config.skinColor,
    config.skinFinish,
    config.skinNormalScale,
    config.eyewear,
    config.eyewearColor,
    config.vandalMask,
    config.nosePatch,
    config.nosePatchColor,
    config.faceGems,
    config.browBar,
    config.hardwareFinish,
    config.beanieTrimColor,
    config.headwear,
    config.headwearColor,
    config.earrings,
    config.earbuds,
    config.earbudColor,
    headRefs,
    accRefs,
    accTextures,
  ])

  // Spring-driven expressions, skin attachments and earrings.
  useFrame(({ clock }, delta) => {
    if (captureRef.current.freezePose) return
    const dt = Math.min(delta, 0.035)

    const activeShapes = isLive ? liveShapesRef.current : manualShapes
    const smile = ((activeShapes.mouthSmileLeft ?? 0) + (activeShapes.mouthSmileRight ?? 0)) * 0.5
    const elapsed = Math.min(delta, 0.12)
    const { smoothstep, damp, lerp, clamp } = THREE.MathUtils
    const speechDrive = speechRef.current
    const speech = speechDrive?.read() ?? null
    const speechEyes = speech ? speechDrive?.eyes() : null
    const presence = speechDrive?.presence?.()
    const speechActive = Boolean(speech || presence)
    const speechMix = presence?.weight ?? 1
    const angry = auraCharge.current = damp(auraCharge.current, config.powerAura && !isLive ? 1 : 0, 7, elapsed)
    const covered = config.vandalMask || config.powerAura

    const gum = bubbleMotion.current
    if (!config.bubbleGum) {
      gum.pending = false
      gum.time = BUBBLE_DURATION
    } else {
      if (!gum.equipped || gum.trigger !== bubbleTriggerCount) gum.pending = true
      if (speechActive || isLive || covered) {
        gum.time = BUBBLE_DURATION
      } else if (gum.pending) {
        gum.pending = false
        gum.time = 0
      } else {
        gum.time = Math.min(BUBBLE_DURATION, gum.time + elapsed)
      }
    }
    gum.equipped = config.bubbleGum
    gum.trigger = bubbleTriggerCount
    sampleBubble(gum.time, bubbleActing)
    gumInflation.current = config.bubbleGum && !covered && isLive && !speechActive && (activeShapes.jawOpen ?? 0) < 0.24
      ? smoothstep(activeShapes.cheekPuff ?? 0, 0.36, 0.92) : bubbleActing.fill
    const bubble = bubbleActing

    const butterfly = butterflyActing.current
    const attention = config.butterfly && !speechActive && !isLive ? butterfly.attention * (1 - bubble.weight) * (1 - angry) : 0
    butterflyFocus.current = damp(butterflyFocus.current, attention, 5.1, elapsed)
    const interest = !speechActive && !isLive ? butterflyFocus.current : 0
    const idea = config.ideaBulb && !speechActive && !isLive ? ideaNotice.current * (1 - bubble.weight) * (1 - angry) : 0

    const mouthMotion = Math.max(activeShapes.jawOpen ?? 0, activeShapes.tongueOut ?? 0,
      activeShapes.mouthPucker ?? 0, activeShapes.mouthFunnel ?? 0, smile * 0.82,
      activeShapes.mouthStretchLeft ?? 0, activeShapes.mouthStretchRight ?? 0)
    const restingSeal = REST_SEAL * (1 - smoothstep(mouthMotion, 0.03, 0.25))
    const cigar = cigarActing.current
    cigar.visible = config.cigar && !covered && !speechActive && mouthMotion < 0.34 && gum.time >= BUBBLE_DURATION &&
      gumInflation.current < 0.06
    const holdingCigar = cigar.visible && !isLive
    cigarTime.current = holdingCigar ? (cigarTime.current + elapsed) % 7.6 : 0
    cigar.grip = damp(cigar.grip, holdingCigar ? 1 : 0, 8.3, elapsed)
    const draw = smoothstep(cigarTime.current, 0.33, 1.00) * (1 - smoothstep(cigarTime.current, 1.16, 1.62))
    const exhale = smoothstep(cigarTime.current, 1.65, 2.00) * (1 - smoothstep(cigarTime.current, 2.23, 3.08))
    cigar.draw = damp(cigar.draw, draw, 9.6, elapsed)
    cigar.exhale = damp(cigar.exhale, exhale, 7.0, elapsed)

    const happyEyes = Math.max(activeShapes.eyeHappyLeft ?? 0, activeShapes.eyeHappyRight ?? 0)
    const cheekExpression = Math.max(smile, happyEyes * 0.8, bubble.grin * 0.67,
      (bubble.mouth.cheekPuff * bubble.weight) * 0.84,
      (activeShapes.cheekPuff ?? 0) * 0.84, (activeShapes.mouthPucker ?? 0) * 0.8)
    const dollBlush = skinShaderUniforms.current.uDollBlush
    dollBlush.value = damp(dollBlush.value, smoothstep(cheekExpression, 0.3, 0.73), 9, dt)

    const key = keyMotion.current
    const equipped = config.headwear === 'windUpKey'
    if (equipped && accRefs.windKey) {
      if (!key.equipped || key.trigger !== presetTriggerCount || (!key.speaking && speech)) {
        key.goal += Math.PI / 2
      }
      key.angle = THREE.MathUtils.damp(key.angle, key.goal, 12, dt)
      accRefs.windKey.rotation.z = key.angle % (Math.PI * 2)
    }
    key.equipped = equipped
    key.speaking = Boolean(speech)
    key.trigger = presetTriggerCount

    if (config.headwear === 'perchDevil' && accRefs.devilBody && accRefs.devilTail) {
      const time = devilClock.current += elapsed
      const twitch = Math.pow(Math.max(0, Math.sin(time * 2.03 - 1.8)), 8)
      accRefs.devilBody.rotation.set(0.042 * Math.sin(time * 2.4), 0.14 * Math.sin(time * 1.26), 0.035 * Math.sin(time * 1.7))
      accRefs.devilTail.rotation.set(0.16 * Math.sin(time * 3.6), -0.13 + 0.27 * Math.sin(time * 2.05), 0.30 * twitch)
      const eyes = accRefs.materials.Acc_DevilEyes
      if (eyes) {
        const beat = time % 3.8
        const blink = smoothstep(beat, 2.73, 2.82) * (1 - smoothstep(beat, 2.86, 3.0))
        eyes.emissiveIntensity = (1 - blink) * (0.90 + 0.23 * twitch)
        eyes.color.setRGB(0.85 * (1 - blink) + 0.004, 0.004, 0.015 * (1 - blink) + 0.004)
      }
    }
    const readout = accRefs.materials.Acc_ScoutReadout
    if (readout && config.eyewear === 'scouter') {
      readout.emissiveIntensity = 0.55 + 0.32 * Math.sin(clock.elapsedTime * 4.3) ** 6
    }

    const closedSum = speechEyes ? speechEyes.blink * 2 : (
      (activeShapes['eyeBlinkLeft'] ?? 0) +
      (activeShapes['eyeBlinkRight'] ?? 0) +
      (activeShapes['eyeHappyLeft'] ?? 0) +
      (activeShapes['eyeHappyRight'] ?? 0) +
      (activeShapes['eyeSleepyLeft'] ?? 0) +
      (activeShapes['eyeSleepyRight'] ?? 0)
    )

    const eyesOpen = closedSum < 0.25 && (activeShapes['eyeWideLeft'] ?? 0) < 0.75
    if (!isLive && !speechEyes && eyesOpen) {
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
        if (name === 'eyeBlinkLeftCurve' || name === 'eyeBlinkRightCurve') continue
        let target = activeShapes[name] ?? 0
        const isBlink = name === 'eyeBlinkLeft' || name === 'eyeBlinkRight'
        const movesMouth = name.startsWith('mouth') || name.startsWith('jaw') || name.startsWith('speech') ||
          name === 'tongueOut' || name === 'cheekPuff'
        if (!speechActive && !isLive) {
          if (name === 'browInnerUp') target = Math.max(target, interest * 0.23, bubble.lift)
          if (name === 'browOuterUpRight') target = Math.max(target, interest * 0.26)
          if (name === 'browOuterUpLeft') target = Math.max(target, idea * 0.48)
          if (name === 'eyeWideLeft' || name === 'eyeWideRight') {
            target = Math.max(target, interest * 0.16 * (1 - closedSum * 0.5), bubble.recoil * 0.18)
          }
          if (name.startsWith('eyeHappy') || name.startsWith('eyeSleepy') || isBlink) {
            target *= 1 - 0.84 * bubble.weight
          }
          if (isBlink) target = Math.max(target, bubble.blink)
          if (name === 'eyeSquintLeft') target = Math.max(target, 0.26 * cigar.draw)
          if (name === 'cheekSquintLeft') target = Math.max(target, 0.23 * cigar.grip + 0.31 * cigar.draw)
          if (name === 'mouthLeft') target = Math.max(target, 0.15 * cigar.grip + 0.20 * cigar.draw)
          if (name === 'mouthPucker') target = Math.max(target, 0.16 * cigar.draw)
          if (name === 'mouthSmileLeft') target = Math.max(target, 0.22 * cigar.grip, 0.24 * interest)
          if (name === 'mouthSmileRight') target = Math.max(target, 0.09 * cigar.exhale, 0.20 * interest)
          if (movesMouth && bubble.weight > 0) target = lerp(target, bubble.mouth[name] ?? 0, bubble.weight)
        }
        if (speechEyes && name.startsWith('eye')) {
          target = THREE.MathUtils.lerp(target, isBlink ? speechEyes.blink : 0, speechMix)
        } else if (!isLive && isBlink) {
          target = Math.max(target, blinkAmountRef.current)
        }
        if (speechEyes && name.startsWith('brow')) {
          target = THREE.MathUtils.lerp(target, name === 'browInnerUp' ? speechEyes.brow : 0, speechMix)
        }
        if (name === 'speechSeal') {
          target = Math.max(target, restingSeal, gumInflation.current * 0.78, cigar.grip * 0.82)
        }
        if (angry > 0.001 && (movesMouth || name.startsWith('brow') || name.startsWith('eye') || name.startsWith('noseSneer'))) {
          target = lerp(target, isBlink ? blinkAmountRef.current : FOCUSED_ANGER[name] ?? 0, angry)
        }
        if (speech && movesMouth) {
          target = THREE.MathUtils.lerp(target, isSpeechChannel(name) ? speech[name] : 0, speechMix)
        }
        if (name === 'jawOpen' && !speech) {
          const tOut = (activeShapes['tongueOut'] ?? 0) * (1 - bubble.weight) * (1 - angry)
          if (tOut > 0.05) {
            target = Math.max(target, tOut * 0.66)
          }
        }
        target = THREE.MathUtils.clamp(target, 0, 1)

        if (!seen.has(name)) {
          seen.add(name)
          if (!springs[name]) springs[name] = { val: 0, vel: 0 }
          if (speech && isSpeechChannel(name)) {
            // The audio clock already interpolates these weights.
            springs[name].val = target
            springs[name].vel = 0
          } else if (speechEyes && isBlink) {
            const blink = springs[name]
            blink.val = THREE.MathUtils.lerp(blink.val, target, Math.min(1, dt * 36))
            blink.vel = 0
          } else {
            stepSpring(springs[name], target, stiffness, damping, dt)
          }
        }
        inf[idx] = THREE.MathUtils.clamp(springs[name].val, 0, 1.06)
      }
      for (const blink of ['eyeBlinkLeft', 'eyeBlinkRight'] as const) {
        const index = dict[`${blink}Curve`]
        if (index !== undefined) {
          const w = THREE.MathUtils.clamp(springs[blink]?.val ?? 0, 0, 1)
          inf[index] = 4 * w * (1 - w)
        }
      }
    }
    for (const { mesh, weights } of accRefs.morphMeshes) {
      if (!mesh.parent?.visible || !mesh.morphTargetInfluences) continue
      for (const [name, index] of weights) {
        mesh.morphTargetInfluences[index] = THREE.MathUtils.clamp(springs[name]?.val ?? 0, 0, 1.06)
      }
    }
    for (const { object, pivot, poses, fit, supports } of accRefs.skinAnchors) {
      if (!object.visible || !object.parent?.visible) continue
      object.position.copy(pivot)
      object.quaternion.identity()
      for (const { name, shift, rotation } of poses) {
        const weight = THREE.MathUtils.clamp(springs[name]?.val ?? 0, 0, 1.06)
        if (weight < 0.0001) continue
        object.position.addScaledVector(shift, weight)
        object.quaternion.multiply(accRefs.rotation.identity().slerp(rotation, weight))
      }
      object.position.sub(accRefs.offset.copy(pivot).applyQuaternion(object.quaternion))
      if (fit) {
        const lift = Math.max(fit.skin,
          config.nosePatch ? fit.patch : 0,
          config.faceGems ? fit.gems : 0,
          config.browBar ? fit.brow : 0)
        object.position.z += lift
        const travel = Math.max(fit.skin, fit.patch, fit.gems, fit.brow) - fit.skin
        for (const { mesh, index } of supports) {
          if (mesh.morphTargetInfluences) {
            mesh.morphTargetInfluences[index] = travel > 0 ? (lift - fit.skin) / travel : 0
          }
        }
      }
    }

    if (headGroupRef.current) {
      headGroupRef.current.position.y = 0

      const targetPitch = isLive ? liveHeadRef.current.pitch : manualHead.pitch
      const targetYaw = isLive ? liveHeadRef.current.yaw : manualHead.yaw
      const targetRoll = isLive ? liveHeadRef.current.roll : manualHead.roll

      const hStiff = isLive ? 180 : 145
      const hDamp = isLive ? 24 : 17.5
      const pitch = lerp(targetPitch, presence?.pitch ?? targetPitch, speechMix) +
        (speech?.jawOpen ?? 0) * 0.039 * speechMix - interest * butterfly.position.y * 0.23 +
        bubble.focus * 0.068 - bubble.recoil * 0.093 + cigar.draw * 0.016 + angry * 0.075 - idea * 0.048
      const rx = stepSpring(pitchSpring.current, pitch, hStiff, hDamp, dt)
      const yaw = lerp(targetYaw, presence?.yaw ?? targetYaw, speechMix) + interest * butterfly.position.x * 0.24 + idea * 0.068
      const roll = lerp(targetRoll, presence?.roll ?? targetRoll, speechMix) + interest * 0.07 + cigar.grip * 0.035
      const ry = stepSpring(yawSpring.current, yaw, hStiff, hDamp, dt)
      const rz = stepSpring(rollSpring.current, roll, hStiff, hDamp, dt)
      headGroupRef.current.rotation.set(rx, ry, rz)

      const dvx = (rx - prevHeadRotRef.current.x) / Math.max(0.004, dt)
      const dvy = (ry - prevHeadRotRef.current.y) / Math.max(0.004, dt)
      const dvz = (rz - prevHeadRotRef.current.z) / Math.max(0.004, dt)
      prevHeadRotRef.current = { x: rx, y: ry, z: rz }

      const cap = capMotion.current
      if (cap.headwear !== config.headwear) {
        cap.headwear = config.headwear
        cap.val = 0.86
        cap.vel = 0
      }
      const tension = Math.min(0.18, (Math.abs(dvx) + 0.55 * Math.abs(dvz)) * 0.055)
      const loft = THREE.MathUtils.clamp(stepSpring(cap, tension, 170, 22, dt), 0, 1)
      for (const { mesh, index } of accRefs.softCrowns) {
        if (mesh.parent?.visible && mesh.morphTargetInfluences) mesh.morphTargetInfluences[index] = loft
      }

      for (const { pivot, frequency, limit, pitch, roll } of accRefs.pendulums) {
        if (!pivot.parent?.visible) {
          pitch.val = pitch.vel = roll.val = roll.vel = 0
          pivot.rotation.set(0, 0, 0)
          continue
        }
        const side = Math.sign(pivot.position.x)
        const targetPitch = THREE.MathUtils.clamp(-rx * 0.19 - dvx * 0.045 - side * dvy * 0.038, -limit, limit)
        const targetRoll = THREE.MathUtils.clamp(-rz * 0.24 - dvz * 0.048 - dvy * 0.019, -limit, limit)
        const stiffness = frequency * frequency
        const damping = frequency * 1.05
        pitch.val = THREE.MathUtils.clamp(stepSpring(pitch, targetPitch, stiffness, damping, dt), -limit, limit)
        roll.val = THREE.MathUtils.clamp(stepSpring(roll, targetRoll, stiffness, damping, dt), -limit, limit)
        pivot.rotation.set(pitch.val, 0, roll.val)
      }

      const sy = THREE.MathUtils.clamp(stepSpring(squashSpring.current, 1.0, 170, 15.5, dt), 0.93, 1.07)
      const sxz = 1.0 / Math.sqrt(sy)
      headGroupRef.current.scale.set(sxz, sy, sxz)
    }

    const manualGaze = isLive ? liveHeadRef.current : manualHead
    const restX = clamp(manualGaze.gazeX, -1, 1)
    const restY = clamp(manualGaze.gazeY, -1, 1)
    let idleX = lerp(restX, 0, bubble.focus * 0.78)
    let idleY = lerp(restY, -0.84, bubble.focus * 0.84)
    if (interest > 0.002 && headGroupRef.current) {
      // The butterfly moves through the studio independently of the head.
      headGroupRef.current.worldToLocal(glance.copy(butterfly.position))
      const depth = Math.max(0.35, glance.z - 0.70)
      idleX = lerp(idleX, clamp(Math.atan2(glance.x, depth) * 1.42, -1, 1), interest * 0.83)
      idleY = lerp(idleY, clamp(Math.atan2(glance.y + 0.20, depth) * 1.33, -1, 1), interest * 0.81)
    }
    idleX = lerp(idleX * (1 - angry * 0.85), 0.66, idea * 0.72)
    idleY = lerp(idleY * (1 - angry * 0.78), 0.77, idea * 0.72)
    const gazeX = lerp(idleX, speechEyes?.x ?? idleX, speechMix)
    const gazeY = lerp(idleY, speechEyes?.y ?? idleY, speechMix)

    for (const eye of [headRefs.eyeLeft, headRefs.eyeRight]) {
      if (eye) {
        const eObj = eye as THREE.Object3D
        const response = Math.min(1, presence ? delta * 19 : dt * 14)
        const convergence = (eye === headRefs.eyeLeft ? -1 : 1) * bubble.focus * 0.045
        eObj.rotation.y = THREE.MathUtils.lerp(eObj.rotation.y, gazeX * 0.28 + convergence, response)
        eObj.rotation.x = THREE.MathUtils.lerp(eObj.rotation.x, -gazeY * 0.22, response)
      }
    }
  }, -1)

  return <>
    <group ref={headGroupRef} name="FetumojiRig">
      <primitive
        object={headScene}
        {...tattooHandlers}
        onClick={onShuffle ? (event: ThreeEvent<MouseEvent>) => {
          if (event.delta > 5 || !headGroupRef.current) return
          const hit = headGroupRef.current.worldToLocal(event.point.clone())
          if (hit.z < 0.25 || hit.y > 0.49) return
          event.stopPropagation()
          onShuffle()
        } : undefined}
      />
      <primitive object={accScene} />
      {config.bubbleGum && headRefs.skin && (
        <BubbleGum skin={headRefs.skin} inflation={gumInflation} captureRef={captureRef} />
      )}
      {config.cigar && headRefs.skin && (
        <Cigar skin={headRefs.skin} acting={cigarActing} captureRef={captureRef} />
      )}
      <AnimeFxProps
        fxType={config.powerAura && fxType === 'anger' ? 'none' : fxType}
        visible
        triggerCount={presetTriggerCount}
      />
    </group>
    {config.powerAura && <PowerAura captureRef={captureRef} />}
    {config.ideaBulb && <IdeaBulb captureRef={captureRef} notice={ideaNotice} />}
    {config.butterfly && <Butterfly acting={butterflyActing} captureRef={captureRef} />}
  </>
}

useGLTF.preload(HEAD_MODEL_URL, '/draco/')
useGLTF.preload(ACCESSORIES_MODEL_URL, '/draco/')
