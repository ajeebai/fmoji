import { EDITION_LIGHTS } from '../styleCatalog'
import { memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import * as THREE from 'three'
import {
  AnimeFxType,
  BlendshapeMap,
  CameraAnglePreset,
  CartoonAnimStyle,
  HeadTransform,
  MemojiConfig,
  LightingPreset,
  SceneCaptureState,
  SceneExporter,
  TattooAnchor,
} from '../types'
import { applyDieCutStickerOutline, cropProfilePicture } from '../utils/exportStudio'
import type { SpeechDrive } from '../speech/visemes'
import { FetumojiModel } from './FetumojiModel'
import { useOutfit } from './useOutfit'

interface MemojiSceneProps {
  config: MemojiConfig
  lighting: LightingPreset
  pfpCircleRef: React.RefObject<HTMLDivElement> | null
  manualShapes: BlendshapeMap
  manualHead: HeadTransform
  animStyle: CartoonAnimStyle
  fxType: AnimeFxType
  presetTriggerCount: number
  bubbleTriggerCount: number
  cameraView: CameraAnglePreset
  cameraViewTrigger: number
  isLive: boolean
  capturedPose: boolean
  reviewing: boolean
  speechRef: React.MutableRefObject<SpeechDrive | null>
  liveShapesRef: React.MutableRefObject<BlendshapeMap>
  liveHeadRef: React.MutableRefObject<HeadTransform>
  selectedTattooId: string | null
  isTattooTab: boolean
  tattooInteraction: boolean
  onSelectTattoo: (id: string | null) => void
  onMoveTattoo: (id: string, anchor: TattooAnchor) => void
  onRegisterExporter: (exporter: SceneExporter) => void
  onReady: (ready: boolean) => void
  onShuffle?: () => void
}

interface TurntableState {
  startTime: number
  durationMs: number
  startAngle: number
  radius: number
  height: number
  recorder: MediaRecorder
  finish: (error?: Error) => void
}

const CAMERA_POSITIONS: Record<CameraAnglePreset, [number, number, number]> = {
  front: [0, -0.1, 4.7],
  threeQuarter: [1.18, -0.02, 4.56],
  back: [1.5, 0.14, -4.46],
}

function CameraAndExportRig({
  cameraView,
  cameraViewTrigger,
  pfpCircleRef,
  bgColor,
  powerAura,
  closeUp,
  captureRef,
  onRegisterExporter,
}: {
  cameraView: CameraAnglePreset
  cameraViewTrigger: number
  pfpCircleRef: React.RefObject<HTMLDivElement> | null
  bgColor: string
  powerAura: boolean
  closeUp: boolean
  captureRef: React.MutableRefObject<SceneCaptureState>
  onRegisterExporter: (exporter: SceneExporter) => void
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null)
  const { gl, scene, camera, size } = useThree()
  const animGoalRef = useRef<THREE.Vector3 | null>(null)
  const turntableRef = useRef<TurntableState | null>(null)
  const orbitPath = useMemo(() => ({
    current: new THREE.Spherical(), goal: new THREE.Spherical(), offset: new THREE.Vector3(),
  }), [])

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return
    const applyFraming = () => {
      const { width, height } = size
      if (!width || !height) return
      const aspectMargin = Number(getComputedStyle(gl.domElement).getPropertyValue('--avatar-aspect-margin')) || 0.84
      const studioZoom = Math.min(1, width / (height * aspectMargin)) * (powerAura ? 0.85 : closeUp ? 1.13 : 1)
      const circle = pfpCircleRef?.current?.getBoundingClientRect()
      camera.zoom = studioZoom
      if (circle && circle.width > 0) {
        const stage = gl.domElement.getBoundingClientRect()
        camera.zoom = Math.min(studioZoom, 1.30 * circle.width / height)
        camera.setViewOffset(
          width, height,
          width / 2 - (circle.left - stage.left + circle.width / 2),
          height / 2 - (circle.top - stage.top + circle.height / 2) - circle.height * 0.055,
          width, height
        )
      } else {
        camera.clearViewOffset()
        camera.updateProjectionMatrix()
      }
    }
    applyFraming()
    const frame = pfpCircleRef?.current
    if (!frame) return
    const observer = new ResizeObserver(applyFraming)
    observer.observe(frame.parentElement ?? frame)
    return () => observer.disconnect()
  }, [camera, gl, pfpCircleRef, powerAura, closeUp, size])

  useEffect(() => {
    if (cameraViewTrigger !== 0) animGoalRef.current = new THREE.Vector3(...CAMERA_POSITIONS[cameraView])
  }, [cameraView, cameraViewTrigger])

  useEffect(() => {
    const hideGizmo = (hidden: boolean) => {
      captureRef.current.hideTattooGizmo = hidden
      captureRef.current.refreshTattooGizmo?.()
    }
    const checkReady = () => {
      if (turntableRef.current) throw new Error('Wait for the turntable to finish before exporting.')
      if (!scene.getObjectByName('FetumojiRoot')) throw new Error('The character is still loading. Try again in a moment.')
      if (scene.getObjectByName('WardrobePending')) throw new Error('Wait for the outfit to finish loading before capturing.')
      if (gl.getContext().isContextLost()) throw new Error('The studio lost its graphics connection. Reload and try again.')
    }
    const exporter: SceneExporter = {
      recordingCanvas: () => {
        checkReady()
        return gl.domElement
      },
      exportPng: async (opts) => {
        checkReady()
        const prevPR = gl.getPixelRatio()
        const prevClearAlpha = gl.getClearAlpha()
        const prevBg = scene.background
        const backdropShadow = scene.getObjectByName('StudioContactShadow')
        const prevShadowVisibility = backdropShadow?.visible
        const prevShadows = gl.shadowMap.enabled
        const targetPR = Math.min(3, Math.max(prevPR, opts?.scale ?? 2))
        let rawUrl: string | null
        let strokePx = 0

        // Render immediately from the current camera and the already-displayed morph weights.
        hideGizmo(true)
        try {
          scene.background = null
          if (backdropShadow && !opts?.squarePfp) backdropShadow.visible = false
          if (opts?.dieCutOutline) gl.shadowMap.enabled = false
          gl.setClearAlpha(0)
          gl.setPixelRatio(targetPR)
          gl.render(scene, camera)

          if (opts?.squarePfp) {
            const { circle, bgColor } = opts.squarePfp
            rawUrl = cropProfilePicture(gl.domElement, circle, bgColor)
          } else {
            rawUrl = gl.domElement.toDataURL('image/png')
            strokePx = Math.round(Math.max(12, Math.min(28, gl.domElement.width * 0.014)))
          }
        } finally {
          gl.setPixelRatio(prevPR)
          gl.setClearAlpha(prevClearAlpha)
          scene.background = prevBg
          if (backdropShadow) backdropShadow.visible = prevShadowVisibility ?? true
          gl.shadowMap.enabled = prevShadows
          hideGizmo(false)
          gl.render(scene, camera)
        }
        if (!rawUrl?.startsWith('data:image/png')) throw new Error('Could not create the PNG. Adjust the framing and try again.')
        return opts?.dieCutOutline ? applyDieCutStickerOutline(rawUrl, strokePx) : rawUrl
      },

      recordTurntable: (opts) => {
        return new Promise((resolve, reject) => {
          checkReady()
          const canvas = gl.domElement
          const controls = controlsRef.current
          if (!controls || !canvas.captureStream || typeof MediaRecorder === 'undefined') {
            throw new Error('This browser cannot record turntable video. PNG exports are available.')
          }
          const mimeType = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4']
            .find((type) => MediaRecorder.isTypeSupported(type))
          const stream = canvas.captureStream(60)
          let recorder: MediaRecorder
          try {
            recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 })
          } catch (error) {
            stream.getTracks().forEach((track) => track.stop())
            throw error
          }

          const chunks: Blob[] = []
          const prevBg = scene.background
          const prevClearAlpha = gl.getClearAlpha()
          const position = camera.position.clone()
          const quaternion = camera.quaternion.clone()
          const controlsEnabled = controls.enabled
          const wasFrozen = captureRef.current.freezePose
          const gizmoWasHidden = captureRef.current.hideTattooGizmo
          let finished = false
          const finish = (error?: Error) => {
            if (finished) return
            finished = true
            turntableRef.current = null
            stream.getTracks().forEach((track) => track.stop())
            scene.background = prevBg
            gl.setClearAlpha(prevClearAlpha)
            camera.position.copy(position)
            camera.quaternion.copy(quaternion)
            controls.enabled = controlsEnabled
            captureRef.current.freezePose = wasFrozen
            hideGizmo(gizmoWasHidden)
            if (error) reject(error)
            else resolve(chunks.length ? new Blob(chunks, { type: recorder.mimeType }) : null)
          }

          recorder.ondataavailable = (event) => {
            if (event.data.size > 0) chunks.push(event.data)
          }
          recorder.onstop = () => finish()
          recorder.onerror = () => finish(new Error('Video recording stopped. Try the turntable again.'))
          animGoalRef.current = null
          controls.enabled = false
          captureRef.current.freezePose = true
          hideGizmo(true)
          scene.background = new THREE.Color(opts?.bgColor ?? bgColor)
          gl.setClearAlpha(1)
          turntableRef.current = {
            startTime: performance.now(),
            durationMs: opts?.durationMs ?? 3600,
            startAngle: Math.atan2(position.x, position.z),
            radius: Math.hypot(position.x, position.z) || 4.65,
            height: position.y,
            recorder,
            finish,
          }
          try {
            recorder.start()
          } catch {
            finish(new Error('Video recording could not start. Try again.'))
          }
        })
      },
    }
    onRegisterExporter(exporter)
  }, [gl, scene, camera, bgColor, captureRef, onRegisterExporter])

  useEffect(() => () => {
    turntableRef.current?.finish(new Error('The studio closed before the recording finished.'))
  }, [])

  useFrame((_, delta) => {
    const tt = turntableRef.current
    if (tt && controlsRef.current) {
      const elapsed = performance.now() - tt.startTime
      const t = Math.min(1, elapsed / tt.durationMs)
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
      const angle = tt.startAngle + ease * Math.PI * 2
      camera.position.set(Math.sin(angle) * tt.radius, tt.height, Math.cos(angle) * tt.radius)
      controlsRef.current.update()

      if (t >= 1 && tt.recorder.state !== 'inactive') tt.recorder.stop()
      return
    }

    const controls = controlsRef.current
    if (!animGoalRef.current || !controls || !controls.enabled) return
    const { current, goal, offset } = orbitPath
    current.setFromVector3(offset.copy(camera.position).sub(controls.target))
    goal.setFromVector3(offset.copy(animGoalRef.current).sub(controls.target))
    const angle = goal.theta - current.theta
    const step = 1 - Math.exp(-10 * delta)
    current.theta += Math.atan2(Math.sin(angle), Math.cos(angle)) * step
    current.phi = THREE.MathUtils.lerp(current.phi, goal.phi, step)
    current.radius = THREE.MathUtils.lerp(current.radius, goal.radius, step)
    camera.position.copy(offset.setFromSpherical(current).add(controls.target))
    controls.update()
    if (camera.position.distanceTo(animGoalRef.current) < 0.02) {
      animGoalRef.current = null
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={[0, -0.22, 0]}
      enablePan={false}
      enableZoom={true}
      enableDamping={true}
      dampingFactor={0.07}
      minDistance={2.6}
      maxDistance={6.0}
      minPolarAngle={Math.PI * 0.18}
      maxPolarAngle={Math.PI * 0.82}
      onStart={() => {
        animGoalRef.current = null
      }}
    />
  )
}

function StudioLights({
  lighting,
  bgColor,
}: {
  lighting: MemojiConfig['lighting']
  bgColor: string
}) {
  const rig = lighting === 'apple' || lighting === 'warm' ? undefined : EDITION_LIGHTS[lighting]
  const { bgTint, bgBounceStrength } = useMemo(() => {
    const c = new THREE.Color(bgColor)
    const hsl = { h: 0, s: 0, l: 0 }
    c.getHSL(hsl)
    const bounce = new THREE.Color().setHSL(
      hsl.h,
      Math.min(1, hsl.s * 0.95),
      Math.max(0.28, Math.min(0.82, hsl.l))
    )
    const moodScale = lighting === 'apple' ? 1 : lighting === 'warm' ? 0.72 : 0.42
    const strength = (0.42 + hsl.s * 0.74) * moodScale
    return { bgTint: `#${bounce.getHexString()}`, bgBounceStrength: strength }
  }, [bgColor, lighting])

  const shadowProps = {
    castShadow: true,
    'shadow-mapSize': [1024, 1024] as [number, number],
    'shadow-camera-near': 1,
    'shadow-camera-far': 12,
    'shadow-camera-left': -2,
    'shadow-camera-right': 2,
    'shadow-camera-top': 2,
    'shadow-camera-bottom': -2,
    'shadow-bias': -0.0005,
    'shadow-radius': 4,
  }

  return (
    <>
      <hemisphereLight
        args={[
          lighting === 'warm' ? '#fff2de' : '#ffffff',
          bgTint,
          0.34 + bgBounceStrength * 0.32,
        ]}
      />
      <directionalLight
        position={[-2.6, -1.6, 1.4]}
        intensity={0.44 * bgBounceStrength}
        color={bgTint}
      />
      <directionalLight
        position={[2.2, 0.8, -3.2]}
        intensity={0.85 * bgBounceStrength}
        color={bgTint}
      />

      {rig && (
        <>
          <directionalLight position={[rig.angle, rig.height, 3.9]} intensity={rig.powers[0]} color={rig.key} {...shadowProps} />
          <directionalLight position={[-3.2, 0.9, 2.5]} intensity={rig.powers[1]} color={rig.fill} />
          <directionalLight position={[3.3, 1.5, -3]} intensity={rig.powers[2]} color={rig.rim} />
        </>
      )}

      {lighting === 'apple' && (
        <>
          <ambientLight intensity={0.28} />
          <directionalLight position={[2.8, 3.6, 4.2]} intensity={1.66} color="#fffbf5" {...shadowProps} />
          <directionalLight position={[-3.2, 1.2, 2.2]} intensity={0.56} color="#e6f0ff" />
          <directionalLight position={[-1.35, 2.7, -4.0]} intensity={1.28} color="#eef5ff" />
        </>
      )}

      {lighting === 'warm' && (
        <>
          <ambientLight intensity={0.22} color="#ffe0bd" />
          <directionalLight position={[4.0, 2.2, 3.2]} intensity={2.55} color="#ffad52" {...shadowProps} />
          <directionalLight position={[-3.4, 0.8, 1.8]} intensity={0.88} color="#ff7ca3" />
          <directionalLight position={[0.2, 2.2, -3.8]} intensity={1.75} color="#ffd57a" />
        </>
      )}
    </>
  )
}

// Cubemap capture and reflection filtering are expensive. Keep the same
// light formers through hovers, slider updates, and camera status changes.
const StudioEnvironment = memo(function StudioEnvironment({ bgColor, lighting }: {
  bgColor: string
  lighting: LightingPreset
}) {
  const [envBg, setEnvBg] = useState(bgColor)
  useEffect(() => {
    const id = window.setTimeout(() => {
      setEnvBg(bgColor)
    }, 90)
    return () => window.clearTimeout(id)
  }, [bgColor])

  const envMood = useMemo(() => {
    if (lighting === 'warm') {
      return {
        overhead: 1.05,
        overheadColor: '#ffdfa8',
        sideL: 2.1,
        sideLColor: '#ff9e7d',
        sideR: 2.2,
        sideRColor: '#ffc266',
        ring: 2.8,
        ringColor: '#ffd485',
      }
    }
    return {
      overhead: 0.85,
      overheadColor: '#fff7f0',
      sideL: 1.75,
      sideLColor: envBg,
      sideR: 1.55,
      sideRColor: envBg,
      ring: 2.6,
      ringColor: envBg,
    }
  }, [lighting, envBg])

  return (
    <Environment resolution={256} frames={1} key={`${envBg}_${lighting}`}>
      <Lightformer
        form="circle"
        intensity={11.8}
        position={[-1.35, 1.35, 4.3]}
        scale={[1.13, 0.84, 1]}
        color="#ffffff"
      />
      <Lightformer
        form="circle"
        intensity={7.0}
        position={[1.55, 1.85, 4.3]}
        scale={0.40}
        color="#ffffff"
      />
      <Lightformer
        form="circle"
        intensity={4.6}
        position={[-0.45, -0.95, 4.4]}
        scale={0.22}
        color="#eef6ff"
      />
      <Lightformer
        form="rect"
        intensity={envMood.overhead}
        position={[0, 5.0, -0.4]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[5, 5, 1]}
        color={envMood.overheadColor}
      />
      <Lightformer
        form="rect"
        intensity={envMood.sideL}
        position={[-4.2, -0.3, -1.1]}
        rotation={[0, Math.PI / 2, 0]}
        scale={[5, 4, 1]}
        color={envMood.sideLColor}
      />
      <Lightformer
        form="rect"
        intensity={envMood.sideR}
        position={[4.2, -0.3, -1.1]}
        rotation={[0, -Math.PI / 2, 0]}
        scale={[5, 4, 1]}
        color={envMood.sideRColor}
      />
      <Lightformer
        form="ring"
        intensity={envMood.ring}
        position={[0, 1.1, -4.4]}
        scale={4.5}
        color={envMood.ringColor}
      />
    </Environment>
  )
})

// This diffuse shadow sits on the floor. Cache the silhouette instead of
// redrawing the model and four blur passes on every camera frame.
const FloorShadow = memo(function FloorShadow() {
  return (
    <group name="StudioContactShadow">
      <ContactShadows position={[0, -1.38, 0]} opacity={0.19} scale={4.2}
        frames={1} blur={3.2} far={2.7} resolution={256} />
    </group>
  )
})

function PrepareFrame({ pieces, pending, onReady }: {
  pieces: ReturnType<typeof useOutfit>['pieces']
  pending: boolean
  onReady: (ready: boolean) => void
}) {
  const { gl, scene, camera } = useThree()
  const waiting = useRef(true)
  useLayoutEffect(() => {
    // Submit shader links together before the first draw waits for any one of them.
    gl.compile(scene, camera)
    waiting.current = true
    onReady(false)
  }, [gl, scene, camera, pieces, pending, onReady])
  useFrame(() => {
    if (pending || !waiting.current) return
    waiting.current = false
    onReady(true)
  })
  return null
}

export function MemojiScene({
  config,
  lighting,
  pfpCircleRef,
  manualShapes,
  manualHead,
  animStyle,
  fxType,
  presetTriggerCount,
  bubbleTriggerCount,
  cameraView,
  cameraViewTrigger,
  isLive,
  capturedPose,
  reviewing,
  speechRef,
  liveShapesRef,
  liveHeadRef,
  selectedTattooId,
  isTattooTab,
  tattooInteraction,
  onSelectTattoo,
  onMoveTattoo,
  onRegisterExporter,
  onReady,
  onShuffle,
}: MemojiSceneProps) {
  const outfit = useOutfit(config)
  const captureRef = useRef<SceneCaptureState>({ freezePose: false, hideTattooGizmo: false })
  const initialView = useRef(cameraView)
  // Keep a little more headroom for gear and the high-reaching prop effects.
  const closeUp = isLive && config.headwear === 'none' && !config.ideaBulb &&
    !config.powerAura && !config.butterfly
  const [compact, setCompact] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [dpr, setDpr] = useState(1)
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (!width || !height) return
      // Budget the interactive preview separately from the 1080 take and still exports.
      const density = Math.min(window.devicePixelRatio, compact ? 1.5 : 2)
      const preview = Math.max(1, Math.min(density, Math.sqrt(1_600_000 / (width * height))))
      setDpr(isLive ? Math.min(2.5, 1080 / width) : preview)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [isLive, compact])
  useEffect(() => {
    const query = window.matchMedia('(max-width: 639px) and (pointer: coarse)')
    const update = () => setCompact(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return <>
    <Canvas
      shadows
      frameloop={reviewing ? 'demand' : 'always'}
      ref={canvas}
      dpr={dpr}
      camera={{ position: CAMERA_POSITIONS[initialView.current], fov: 35 }}
      gl={{
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.04,
      }}
      className="h-full w-full"
    >
      <StudioLights lighting={lighting} bgColor={config.bgColor} />

      <Suspense fallback={null}>
        <StudioEnvironment bgColor={config.bgColor} lighting={lighting} />

        {outfit.pending && <group name="WardrobePending" />}
        <FetumojiModel
          pieces={outfit.pieces}
          config={config}
          manualShapes={manualShapes}
          manualHead={manualHead}
          animStyle={animStyle}
          fxType={fxType}
          presetTriggerCount={presetTriggerCount}
          bubbleTriggerCount={bubbleTriggerCount}
          isLive={isLive || capturedPose}
          speechRef={speechRef}
          liveShapesRef={isLive ? liveShapesRef : { current: manualShapes }}
          liveHeadRef={isLive ? liveHeadRef : { current: manualHead }}
          selectedTattooId={selectedTattooId}
          isTattooTab={isTattooTab}
          onSelectTattoo={onSelectTattoo}
          onMoveTattoo={onMoveTattoo}
          tattooInteraction={tattooInteraction}
          onShuffle={onShuffle}
          captureRef={captureRef}
        />

        <FloorShadow />
        <PrepareFrame pieces={outfit.pieces} pending={outfit.pending} onReady={onReady} />
      </Suspense>

      <CameraAndExportRig
        cameraView={cameraView}
        cameraViewTrigger={cameraViewTrigger}
        pfpCircleRef={pfpCircleRef}
        bgColor={config.bgColor}
        powerAura={config.powerAura}
        closeUp={closeUp}
        captureRef={captureRef}
        onRegisterExporter={onRegisterExporter}
      />
    </Canvas>
    {outfit.pending && (
      <div className="studio-gear-status" role="status">
        {outfit.failed
          ? <button onClick={outfit.retry}>Outfit unavailable · Retry</button>
          : 'Loading outfit…'}
      </div>
    )}
  </>
}
