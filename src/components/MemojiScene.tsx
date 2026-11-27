import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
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
  SceneExporter,
} from '../types'
import { applyDieCutStickerOutline } from '../utils/exportStudio'
import { FetumojiModel } from './FetumojiModel'

interface MemojiSceneProps {
  config: MemojiConfig
  manualShapes: BlendshapeMap
  manualHead: HeadTransform
  animStyle: CartoonAnimStyle
  fxType: AnimeFxType
  presetTriggerCount: number
  cameraView: CameraAnglePreset
  cameraViewTrigger: number
  isLive: boolean
  liveShapesRef: React.MutableRefObject<BlendshapeMap>
  liveHeadRef: React.MutableRefObject<HeadTransform>
  onRegisterExporter: (exporter: SceneExporter) => void
}

interface TurntableState {
  active: boolean
  startTime: number
  durationMs: number
  startAngle: number
  radius: number
  height: number
  resolve: (blob: Blob | null) => void
  recorder: MediaRecorder | null
  chunks: Blob[]
  prevBg: THREE.Color | THREE.Texture | null
  prevClearAlpha: number
}

/**
 * Unified Camera Rig + High-Res Die-Cut Sticker & 360° Turntable Video Exporter
 */
function CameraAndExportRig({
  cameraView,
  cameraViewTrigger,
  bgColor,
  bgMode,
  onRegisterExporter,
}: {
  cameraView: CameraAnglePreset
  cameraViewTrigger: number
  bgColor: string
  bgMode: MemojiConfig['bgMode']
  onRegisterExporter: (exporter: SceneExporter) => void
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null)
  const { gl, scene, camera } = useThree()
  const animGoalRef = useRef<THREE.Vector3 | null>(null)
  const turntableRef = useRef<TurntableState | null>(null)

  useEffect(() => {
    if (cameraViewTrigger === 0) return
    if (cameraView === 'front') {
      animGoalRef.current = new THREE.Vector3(0.0, 0.04, 4.38)
    } else if (cameraView === 'threeQuarter') {
      animGoalRef.current = new THREE.Vector3(1.16, 0.14, 4.22)
    } else if (cameraView === 'back') {
      animGoalRef.current = new THREE.Vector3(1.48, 0.28, -4.12)
    }
  }, [cameraView, cameraViewTrigger])

  // Register 2x Hi-Res PNG / Die-Cut Outline Sticker & 360° Turntable Video exporters
  useEffect(() => {
    const exporter: SceneExporter = {
      exportPng: async (opts) => {
        const scale = opts?.scale ?? 2
        const dieCutOutline = Boolean(opts?.dieCutOutline)

        const prevPR = gl.getPixelRatio()
        const prevClearAlpha = gl.getClearAlpha()
        const prevBg = scene.background
        const targetPR = Math.min(3, Math.max(prevPR, scale))

        try {
          scene.background = null
          gl.setClearAlpha(0)
          gl.setPixelRatio(targetPR)
          gl.render(scene, camera)
          const rawUrl = gl.domElement.toDataURL('image/png')

          if (dieCutOutline) {
            const strokePx = Math.round(Math.max(12, Math.min(28, gl.domElement.width * 0.014)))
            return await applyDieCutStickerOutline(rawUrl, strokePx)
          }
          return rawUrl
        } finally {
          gl.setPixelRatio(prevPR)
          gl.setClearAlpha(prevClearAlpha)
          scene.background = prevBg
          gl.render(scene, camera)
        }
      },

      recordTurntable: (opts) => {
        return new Promise((resolve) => {
          if (turntableRef.current?.active || typeof MediaRecorder === 'undefined') {
            resolve(null)
            return
          }
          const durationMs = opts?.durationMs ?? 3600
          const canvas = gl.domElement
          if (!canvas.captureStream) {
            resolve(null)
            return
          }

          const stream = canvas.captureStream(60)
          const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
            ? 'video/webm;codecs=vp9'
            : MediaRecorder.isTypeSupported('video/webm')
              ? 'video/webm'
              : ''

          const chunks: Blob[] = []
          const recorder = mimeType
            ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 })
            : new MediaRecorder(stream)

          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data)
          }

          const prevBg = scene.background
          const prevClearAlpha = gl.getClearAlpha()
          const fillHex = opts?.bgColor ?? (bgMode === 'transparent' ? '#f2f3f7' : bgColor)
          scene.background = new THREE.Color(fillHex)
          gl.setClearAlpha(1)

          const radius = Math.hypot(camera.position.x, camera.position.z) || 4.35
          const startAngle = Math.atan2(camera.position.x, camera.position.z)
          const height = camera.position.y

          animGoalRef.current = null
          turntableRef.current = {
            active: true,
            startTime: performance.now(),
            durationMs,
            startAngle,
            radius,
            height,
            resolve,
            recorder,
            chunks,
            prevBg,
            prevClearAlpha,
          }

          recorder.onstop = () => {
            const st = turntableRef.current
            if (st) {
              scene.background = st.prevBg
              gl.setClearAlpha(st.prevClearAlpha)
              turntableRef.current = null
            }
            const blob = new Blob(chunks, { type: mimeType || 'video/webm' })
            resolve(blob.size > 0 ? blob : null)
          }

          recorder.start()
        })
      },
    }
    onRegisterExporter(exporter)
  }, [gl, scene, camera, bgColor, bgMode, onRegisterExporter])

  useFrame((_, delta) => {
    // Active 360° Turntable smooth orbit recording
    const tt = turntableRef.current
    if (tt && tt.active && controlsRef.current) {
      const elapsed = performance.now() - tt.startTime
      const t = Math.min(1, elapsed / tt.durationMs)
      // Smooth ease-in-out full 360° orbit returning seamlessly to start angle!
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
      const angle = tt.startAngle + ease * Math.PI * 2
      camera.position.set(
        Math.sin(angle) * tt.radius,
        tt.height,
        Math.cos(angle) * tt.radius
      )
      controlsRef.current.update()

      if (t >= 1) {
        tt.active = false
        if (tt.recorder && tt.recorder.state !== 'inactive') {
          tt.recorder.stop()
        }
      }
      return
    }

    if (!animGoalRef.current || !controlsRef.current) return
    const dt = Math.min(delta, 0.05)
    camera.position.lerp(animGoalRef.current, Math.min(1, dt * 7.5))
    controlsRef.current.update()
    if (camera.position.distanceTo(animGoalRef.current) < 0.02) {
      animGoalRef.current = null
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      target={[0, 0.04, 0]}
      enablePan={false}
      enableZoom={true}
      enableDamping={true}
      dampingFactor={0.07}
      minDistance={2.5}
      maxDistance={5.4}
      minPolarAngle={Math.PI * 0.18}
      maxPolarAngle={Math.PI * 0.82}
      onStart={() => {
        animGoalRef.current = null
      }}
    />
  )
}

/**
 * Dynamic Background-Aware Studio Lighting Rig:
 * Realistically bounces the user's chosen background color onto the skin's chin, cheeks,
 * ears, and rim silhouette — plus 8 distinct studio lighting moods!
 */
function StudioLights({
  lighting,
  bgColor,
  bgMode,
}: {
  lighting: MemojiConfig['lighting']
  bgColor: string
  bgMode: MemojiConfig['bgMode']
}) {
  const { bgTint, bgBounceStrength } = useMemo(() => {
    if (bgMode === 'transparent') {
      return { bgTint: '#e2e8f0', bgBounceStrength: 0.35 }
    }
    const c = new THREE.Color(bgColor)
    const hsl = { h: 0, s: 0, l: 0 }
    c.getHSL(hsl)
    const bounce = new THREE.Color().setHSL(
      hsl.h,
      Math.min(1, hsl.s * 0.95),
      Math.max(0.28, Math.min(0.82, hsl.l))
    )
    const strength = 0.45 + hsl.s * 0.72
    return { bgTint: `#${bounce.getHexString()}`, bgBounceStrength: strength }
  }, [bgColor, bgMode])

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
      {/* REAL-TIME BACKGROUND COLOR BOUNCE ON SKIN (chin/cheeks/ears/rim wrap!) */}
      <hemisphereLight args={['#ffffff', bgTint, 0.38 + bgBounceStrength * 0.34]} />
      <directionalLight
        position={[-2.6, -1.6, 1.4]}
        intensity={0.42 * bgBounceStrength}
        color={bgTint}
      />
      <directionalLight
        position={[2.2, 0.8, -3.2]}
        intensity={0.85 * bgBounceStrength}
        color={bgTint}
      />

      {lighting === 'apple' && (
        <>
          <ambientLight intensity={0.28} />
          <directionalLight position={[2.8, 3.6, 4.2]} intensity={1.78} color="#fffbf5" {...shadowProps} />
          <directionalLight position={[-3.2, 1.2, 2.2]} intensity={0.58} color="#e6f0ff" />
          <directionalLight position={[0.0, 2.4, -4.0]} intensity={1.15} color="#ffffff" />
        </>
      )}

      {lighting === 'softbox' && (
        <>
          <ambientLight intensity={0.44} />
          <directionalLight position={[1.4, 4.2, 4.8]} intensity={1.38} color="#ffffff" {...shadowProps} />
          <directionalLight position={[-3.4, 2.0, 3.0]} intensity={0.82} color="#f5f8ff" />
          <directionalLight position={[3.2, -0.5, 2.6]} intensity={0.52} color="#fff6f0" />
          <directionalLight position={[0.0, 2.2, -3.6]} intensity={0.78} color="#eef4ff" />
        </>
      )}

      {lighting === 'anime' && (
        <>
          <ambientLight intensity={0.34} />
          <directionalLight position={[3.6, 3.2, 3.4]} intensity={2.15} color="#fff7ed" {...shadowProps} />
          <directionalLight position={[-3.4, 0.4, 1.8]} intensity={0.62} color="#c4b5fd" />
          <directionalLight position={[-1.6, 2.8, -3.6]} intensity={1.95} color="#67e8f9" />
          <directionalLight position={[2.4, 2.2, -3.2]} intensity={1.45} color="#fda4af" />
        </>
      )}

      {lighting === 'warm' && (
        <>
          <ambientLight intensity={0.26} color="#fff0df" />
          <directionalLight position={[3.8, 2.6, 3.6]} intensity={2.0} color="#ffd09b" {...shadowProps} />
          <directionalLight position={[-3.2, 1.4, 2.0]} intensity={0.68} color="#ffb4c8" />
          <directionalLight position={[0.0, 2.0, -3.8]} intensity={1.25} color="#ffe4b5" />
        </>
      )}

      {lighting === 'pastel' && (
        <>
          <ambientLight intensity={0.38} color="#fdf4ff" />
          <directionalLight position={[2.6, 3.4, 4.0]} intensity={1.55} color="#fff5fa" {...shadowProps} />
          <directionalLight position={[-3.4, 1.6, 2.4]} intensity={0.95} color="#bae6fd" />
          <directionalLight position={[2.4, -0.8, 2.2]} intensity={0.68} color="#fbcfe8" />
          <directionalLight position={[0.0, 2.6, -3.6]} intensity={1.1} color="#ddd6fe" />
        </>
      )}

      {lighting === 'neon' && (
        <>
          <ambientLight intensity={0.18} color="#281d48" />
          <directionalLight position={[2.2, 3.0, 4.0]} intensity={1.18} color="#ffffff" {...shadowProps} />
          <pointLight position={[-3.2, 1.2, 2.6]} intensity={9.5} color="#ff3c9b" distance={10} />
          <pointLight position={[3.2, 0.8, 2.2]} intensity={9.5} color="#00e0ff" distance={10} />
          <directionalLight position={[0, 2.4, -3.6]} intensity={1.7} color="#a855f7" />
        </>
      )}

      {lighting === 'rim' && (
        <>
          <ambientLight intensity={0.14} />
          <directionalLight position={[2.4, 2.6, 3.8]} intensity={1.42} color="#f5f8ff" {...shadowProps} />
          <directionalLight position={[-3.4, 2.4, -2.8]} intensity={2.45} color="#7dd3fc" />
          <directionalLight position={[3.4, 1.2, -2.6]} intensity={2.05} color="#fda4af" />
        </>
      )}

      {lighting === 'noir' && (
        <>
          <ambientLight intensity={0.08} />
          <directionalLight position={[4.2, 3.4, 2.8]} intensity={2.35} color="#ffffff" {...shadowProps} />
          <directionalLight position={[-3.4, 0.2, -2.6]} intensity={1.55} color="#94a3b8" />
        </>
      )}
    </>
  )
}

export function MemojiScene({
  config,
  manualShapes,
  manualHead,
  animStyle,
  fxType,
  presetTriggerCount,
  cameraView,
  cameraViewTrigger,
  isLive,
  liveShapesRef,
  liveHeadRef,
  onRegisterExporter,
}: MemojiSceneProps) {
  // Gently debounce Environment cubemap tint (90ms) so dragging color wheel stays locked 60-120fps!
  const [envBg, setEnvBg] = useState(config.bgColor)
  useEffect(() => {
    const id = window.setTimeout(() => {
      setEnvBg(config.bgMode === 'transparent' ? '#eef2f6' : config.bgColor)
    }, 90)
    return () => window.clearTimeout(id)
  }, [config.bgColor, config.bgMode])

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [1.16, 0.14, 4.22], fov: 35 }}
      gl={{
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.04,
      }}
      className="h-full w-full"
    >
      <StudioLights lighting={config.lighting} bgColor={config.bgColor} bgMode={config.bgMode} />

      <Suspense fallback={null}>
        {/* Background-reactive Apple Studio Environment (256px):
            Crisp twin white Pixar eye pearls visible from BOTH 3/4 & Front views,
            with side bounce panels tucked slightly behind equator so obsidian eyes stay jet-black! */}
        <Environment resolution={256} frames={1} key={`${envBg}_${config.lighting}`}>
          {/* Primary crisp Pixar eye sparkle aligned cleanly for hero 3/4 & Front reflections */}
          <Lightformer
            form="circle"
            intensity={15.0}
            position={[-1.35, 1.35, 4.3]}
            scale={0.62}
            color="#ffffff"
          />
          {/* Secondary upper-right crisp studio sparkle for Front & right-orbit reflections */}
          <Lightformer
            form="circle"
            intensity={11.5}
            position={[1.55, 1.85, 4.3]}
            scale={0.44}
            color="#ffffff"
          />
          {/* Tiny lower-center Pixar mini-pearl catchlight */}
          <Lightformer
            form="circle"
            intensity={9.0}
            position={[-0.45, -0.95, 4.4]}
            scale={0.22}
            color="#eef6ff"
          />
          {/* Overhead soft wrap */}
          <Lightformer
            form="rect"
            intensity={0.85}
            position={[0, 5.0, -0.4]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[5, 5, 1]}
            color="#fff7f0"
          />
          {/* Dynamic background-colored side & rear bounce panels (tucked behind Z=-1.0 to keep front eyes jet black!) */}
          <Lightformer
            form="rect"
            intensity={1.75}
            position={[-4.2, -0.3, -1.1]}
            rotation={[0, Math.PI / 2, 0]}
            scale={[5, 4, 1]}
            color={envBg}
          />
          <Lightformer
            form="rect"
            intensity={1.55}
            position={[4.2, -0.3, -1.1]}
            rotation={[0, -Math.PI / 2, 0]}
            scale={[5, 4, 1]}
            color={envBg}
          />
          <Lightformer
            form="ring"
            intensity={2.6}
            position={[0, 1.1, -4.4]}
            scale={4.5}
            color={envBg}
          />
        </Environment>

        <FetumojiModel
          config={config}
          manualShapes={manualShapes}
          manualHead={manualHead}
          animStyle={animStyle}
          fxType={fxType}
          presetTriggerCount={presetTriggerCount}
          isLive={isLive}
          liveShapesRef={liveShapesRef}
          liveHeadRef={liveHeadRef}
        />

        <ContactShadows
          position={[0, -1.04, 0]}
          opacity={0.24}
          scale={3.6}
          blur={2.6}
          far={2.0}
        />
      </Suspense>

      <CameraAndExportRig
        cameraView={cameraView}
        cameraViewTrigger={cameraViewTrigger}
        bgColor={config.bgColor}
        bgMode={config.bgMode}
        onRegisterExporter={onRegisterExporter}
      />
    </Canvas>
  )
}
