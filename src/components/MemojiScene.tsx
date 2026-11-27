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
  selectedTattooId: string | null
  isTattooTab: boolean
  isDraggingTattoo: boolean
  onSelectTattoo: (id: string | null) => void
  onMoveTattoo: (id: string, u: number, v: number) => void
  onDraggingTattooChange: (dragging: boolean) => void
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
 * Unified Camera Rig + High-Res Transparent PNG / Die-Cut Sticker / Square PFP & 360° Turntable Video Exporter
 */
function CameraAndExportRig({
  cameraView,
  cameraViewTrigger,
  bgColor,
  isDraggingTattoo,
  suppressGizmoRef,
  onRegisterExporter,
}: {
  cameraView: CameraAnglePreset
  cameraViewTrigger: number
  bgColor: string
  isDraggingTattoo: boolean
  suppressGizmoRef: React.MutableRefObject<boolean>
  onRegisterExporter: (exporter: SceneExporter) => void
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null)
  const { gl, scene, camera } = useThree()
  const animGoalRef = useRef<THREE.Vector3 | null>(null)
  const turntableRef = useRef<TurntableState | null>(null)

  useEffect(() => {
    if (cameraViewTrigger === 0) return
    if (cameraView === 'front') {
      animGoalRef.current = new THREE.Vector3(0.0, -0.1, 4.7)
    } else if (cameraView === 'threeQuarter') {
      animGoalRef.current = new THREE.Vector3(1.18, -0.02, 4.56)
    } else if (cameraView === 'back') {
      animGoalRef.current = new THREE.Vector3(1.5, 0.14, -4.46)
    }
  }, [cameraView, cameraViewTrigger])

  useEffect(() => {
    const exporter: SceneExporter = {
      exportPng: async (opts) => {
        const scale = opts?.scale ?? 2
        const dieCutOutline = Boolean(opts?.dieCutOutline)
        const squarePfpBg = opts?.squarePfpBg ?? null

        const prevPR = gl.getPixelRatio()
        const prevClearAlpha = gl.getClearAlpha()
        const prevBg = scene.background
        const targetPR = Math.min(3, Math.max(prevPR, scale))

        suppressGizmoRef.current = true
        // Wait 1 RAF so tattoo gizmo ring hides cleanly before snapshot
        await new Promise((r) => requestAnimationFrame(r))

        try {
          scene.background = null
          gl.setClearAlpha(0)
          gl.setPixelRatio(targetPR)
          gl.render(scene, camera)
          const rawUrl = gl.domElement.toDataURL('image/png')

          if (squarePfpBg) {
            // Render crisp 1080×1080 square Instagram PFP centered on the head with studio radial gradient!
            return await new Promise<string>((resolve) => {
              const img = new Image()
              img.onload = () => {
                const out = document.createElement('canvas')
                out.width = 1080
                out.height = 1080
                const ctx = out.getContext('2d')!
                const grad = ctx.createRadialGradient(540, 460, 60, 540, 540, 760)
                grad.addColorStop(0, '#ffffff44')
                grad.addColorStop(1, '#00000018')
                ctx.fillStyle = squarePfpBg
                ctx.fillRect(0, 0, 1080, 1080)
                ctx.fillStyle = grad
                ctx.fillRect(0, 0, 1080, 1080)
                // Crop centered square matching the full circular IG PFP preview ring!
                const side = Math.min(img.width, img.height) * 0.84
                const sx = (img.width - side) * 0.5
                const sy = Math.max(0, img.height * 0.44 - side * 0.5)
                ctx.drawImage(img, sx, sy, side, side, 0, 0, 1080, 1080)
                resolve(out.toDataURL('image/png'))
              }
              img.onerror = () => resolve(rawUrl)
              img.src = rawUrl
            })
          }

          if (dieCutOutline) {
            const strokePx = Math.round(Math.max(12, Math.min(28, gl.domElement.width * 0.014)))
            return await applyDieCutStickerOutline(rawUrl, strokePx)
          }
          return rawUrl
        } finally {
          suppressGizmoRef.current = false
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
          const fillHex = opts?.bgColor ?? bgColor
          scene.background = new THREE.Color(fillHex)
          gl.setClearAlpha(1)

          const radius = Math.hypot(camera.position.x, camera.position.z) || 4.65
          const startAngle = Math.atan2(camera.position.x, camera.position.z)
          const height = camera.position.y

          animGoalRef.current = null
          suppressGizmoRef.current = true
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
            suppressGizmoRef.current = false
            const blob = new Blob(chunks, { type: mimeType || 'video/webm' })
            resolve(blob.size > 0 ? blob : null)
          }

          recorder.start()
        })
      },
    }
    onRegisterExporter(exporter)
  }, [gl, scene, camera, bgColor, suppressGizmoRef, onRegisterExporter])

  useFrame((_, delta) => {
    const tt = turntableRef.current
    if (tt && tt.active && controlsRef.current) {
      const elapsed = performance.now() - tt.startTime
      const t = Math.min(1, elapsed / tt.durationMs)
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
      const angle = tt.startAngle + ease * Math.PI * 2
      camera.position.set(Math.sin(angle) * tt.radius, tt.height, Math.cos(angle) * tt.radius)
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
      enabled={!isDraggingTattoo}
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

/**
 * 5 Sharply Differentiated Studio Lighting Moods + Dynamic Background Bounce
 */
function StudioLights({
  lighting,
  bgColor,
}: {
  lighting: MemojiConfig['lighting']
  bgColor: string
}) {
  const { bgTint, bgBounceStrength } = useMemo(() => {
    const c = new THREE.Color(bgColor)
    const hsl = { h: 0, s: 0, l: 0 }
    c.getHSL(hsl)
    const bounce = new THREE.Color().setHSL(
      hsl.h,
      Math.min(1, hsl.s * 0.95),
      Math.max(0.28, Math.min(0.82, hsl.l))
    )
    const moodScale: Record<MemojiConfig['lighting'], number> = {
      apple: 1.0,
      warm: 0.72,
      rim: 0.32,
      neon: 0.26,
      noir: 0.12,
    }
    const strength = (0.42 + hsl.s * 0.74) * moodScale[lighting]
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
          lighting === 'noir' ? '#cbd5e1' : lighting === 'warm' ? '#fff2de' : '#ffffff',
          bgTint,
          lighting === 'noir'
            ? 0.08
            : lighting === 'neon'
              ? 0.14
              : lighting === 'rim'
                ? 0.18
                : 0.34 + bgBounceStrength * 0.32,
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

      {lighting === 'apple' && (
        <>
          <ambientLight intensity={0.28} />
          <directionalLight position={[2.8, 3.6, 4.2]} intensity={1.82} color="#fffbf5" {...shadowProps} />
          <directionalLight position={[-3.2, 1.2, 2.2]} intensity={0.62} color="#e6f0ff" />
          <directionalLight position={[0.0, 2.4, -4.0]} intensity={1.15} color="#ffffff" />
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

      {lighting === 'neon' && (
        <>
          <ambientLight intensity={0.1} color="#1e1b4b" />
          <directionalLight position={[0.8, 2.8, 3.8]} intensity={0.62} color="#f5f3ff" {...shadowProps} />
          <pointLight position={[-3.0, 1.1, 2.4]} intensity={16.5} color="#ff1e8e" distance={11} />
          <pointLight position={[3.0, 0.7, 2.2]} intensity={16.5} color="#00f0ff" distance={11} />
          <directionalLight position={[0, 2.6, -3.4]} intensity={2.45} color="#a855f7" />
        </>
      )}

      {lighting === 'rim' && (
        <>
          <ambientLight intensity={0.07} color="#0f172a" />
          <directionalLight position={[1.4, 2.0, 3.8]} intensity={0.68} color="#e2e8f0" {...shadowProps} />
          <directionalLight position={[-3.6, 2.4, -2.5]} intensity={3.35} color="#38bdf8" />
          <directionalLight position={[3.6, 1.2, -2.5]} intensity={2.95} color="#fb7185" />
          <directionalLight position={[0.0, -2.2, -2.8]} intensity={1.1} color="#c084fc" />
        </>
      )}

      {lighting === 'noir' && (
        <>
          <ambientLight intensity={0.025} color="#0b0f19" />
          <directionalLight position={[4.8, 2.6, 1.3]} intensity={3.25} color="#ffffff" {...shadowProps} />
          <directionalLight position={[-3.8, 0.9, -2.9]} intensity={1.85} color="#cbd5e1" />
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
  selectedTattooId,
  isTattooTab,
  isDraggingTattoo,
  onSelectTattoo,
  onMoveTattoo,
  onDraggingTattooChange,
  onRegisterExporter,
}: MemojiSceneProps) {
  const suppressGizmoRef = useRef(false)
  const [envBg, setEnvBg] = useState(config.bgColor)
  useEffect(() => {
    const id = window.setTimeout(() => {
      setEnvBg(config.bgColor)
    }, 90)
    return () => window.clearTimeout(id)
  }, [config.bgColor])

  const envMood = useMemo(() => {
    if (config.lighting === 'noir') {
      return {
        overhead: 0.16,
        overheadColor: '#d4dce8',
        sideL: 0.25,
        sideLColor: '#1e293b',
        sideR: 0.35,
        sideRColor: '#64748b',
        ring: 1.4,
        ringColor: '#cbd5e1',
      }
    }
    if (config.lighting === 'neon') {
      return {
        overhead: 0.35,
        overheadColor: '#a855f7',
        sideL: 3.4,
        sideLColor: '#ff1e8e',
        sideR: 3.4,
        sideRColor: '#00f0ff',
        ring: 3.2,
        ringColor: '#9333ea',
      }
    }
    if (config.lighting === 'rim') {
      return {
        overhead: 0.28,
        overheadColor: '#94a3b8',
        sideL: 2.8,
        sideLColor: '#38bdf8',
        sideR: 2.6,
        sideRColor: '#fb7185',
        ring: 3.6,
        ringColor: '#e0f2fe',
      }
    }
    if (config.lighting === 'warm') {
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
  }, [config.lighting, envBg])

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [1.18, -0.02, 4.56], fov: 35 }}
      gl={{
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: config.lighting === 'noir' ? 0.96 : 1.04,
      }}
      className="h-full w-full"
    >
      <StudioLights lighting={config.lighting} bgColor={config.bgColor} />

      <Suspense fallback={null}>
        <Environment resolution={256} frames={1} key={`${envBg}_${config.lighting}`}>
          <Lightformer
            form="circle"
            intensity={15.0}
            position={[-1.35, 1.35, 4.3]}
            scale={0.62}
            color="#ffffff"
          />
          <Lightformer
            form="circle"
            intensity={11.5}
            position={[1.55, 1.85, 4.3]}
            scale={0.44}
            color="#ffffff"
          />
          <Lightformer
            form="circle"
            intensity={9.0}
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
          selectedTattooId={selectedTattooId}
          isTattooTab={isTattooTab}
          onSelectTattoo={onSelectTattoo}
          onMoveTattoo={onMoveTattoo}
          onDraggingTattooChange={onDraggingTattooChange}
          suppressGizmoRef={suppressGizmoRef}
        />

        {/* Buoyant floating studio shadow well below the chin (generous airy gap above floor!) */}
        <ContactShadows
          position={[0, -1.38, 0]}
          opacity={config.lighting === 'noir' ? 0.34 : 0.19}
          scale={4.2}
          blur={3.2}
          far={2.7}
        />
      </Suspense>

      <CameraAndExportRig
        cameraView={cameraView}
        cameraViewTrigger={cameraViewTrigger}
        bgColor={config.bgColor}
        isDraggingTattoo={isDraggingTattoo}
        suppressGizmoRef={suppressGizmoRef}
        onRegisterExporter={onRegisterExporter}
      />
    </Canvas>
  )
}
