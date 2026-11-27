import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Camera,
  CameraOff,
  ChevronDown,
  Circle,
  Dices,
  Download,
  Film,
  Image as ImageIcon,
  Pipette,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import {
  DEFAULT_CONFIG,
  EXPRESSION_PRESETS,
  LOCKED_SKIN,
  createTattooStamp,
  generateRandomLook,
} from './presets'
import {
  AnimeFxType,
  BlendshapeMap,
  CameraAnglePreset,
  CartoonAnimStyle,
  HeadTransform,
  MemojiConfig,
  SceneExporter,
  StyleVibe,
  TattooStamp,
  UniversalTattooKind,
} from './types'
import { buildBackdropCss } from './utils/color'
import { triggerDownload } from './utils/exportStudio'
import { useFaceTracker } from './hooks/useFaceTracker'
import { MemojiScene } from './components/MemojiScene'
import { CategoryId, CustomizerPanel } from './components/CustomizerPanel'

const NEUTRAL_HEAD: HeadTransform = {
  pitch: 0,
  yaw: 0,
  roll: 0,
  gazeX: 0,
  gazeY: 0,
}

export default function App() {
  const [config, setConfig] = useState<MemojiConfig>(DEFAULT_CONFIG)
  const [activePresetId, setActivePresetId] = useState<string>('neutral')
  const [animStyle, setAnimStyle] = useState<CartoonAnimStyle>('calm')
  const [fxType, setFxType] = useState<AnimeFxType>('none')
  const [presetTriggerCount, setPresetTriggerCount] = useState<number>(0)
  const [cameraView, setCameraView] = useState<CameraAnglePreset>('threeQuarter')
  const [cameraViewTrigger, setCameraViewTrigger] = useState<number>(0)
  const [manualShapes, setManualShapes] = useState<BlendshapeMap>({
    mouthSmileLeft: 0.08,
    mouthSmileRight: 0.08,
  })
  const [manualHead, setManualHead] = useState<HeadTransform>(NEUTRAL_HEAD)
  const [hoveredPresetLabel, setHoveredPresetLabel] = useState<string | null>(null)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [drawerHeight, setDrawerHeight] = useState<number>(138)

  // Draggable surface tattoo state & Instagram Profile Picture Circle Preview state
  const [activeCategory, setActiveCategory] = useState<CategoryId>('vibes')
  const [selectedTattooId, setSelectedTattooId] = useState<string | null>(null)
  const [isDraggingTattoo, setIsDraggingTattoo] = useState(false)
  const [igPreview, setIgPreview] = useState(false)

  const exporterRef = useRef<SceneExporter | null>(null)
  const exportMenuRef = useRef<HTMLDivElement>(null)
  const drawerRef = useRef<HTMLElement>(null)
  const tracker = useFaceTracker()

  const backdropInfo = buildBackdropCss('studio', config.bgColor)

  // Observe overlay drawer height so expression bar floats smoothly above it while <Canvas> NEVER resizes!
  useEffect(() => {
    const el = drawerRef.current
    if (!el) return
    const update = () => setDrawerHeight(el.getBoundingClientRect().height)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!exportMenuOpen) return
    const onDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false)
      }
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [exportMenuOpen])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2400)
  }, [])

  const handleChangeConfig = useCallback((patch: Partial<MemojiConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch, ...LOCKED_SKIN, bgMode: 'studio' }))
  }, [])

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      if (tracker.isActive) tracker.stop()
      const preset = EXPRESSION_PRESETS.find((p) => p.id === presetId)
      if (!preset) return
      setActivePresetId(presetId)
      setAnimStyle(preset.animStyle)
      setFxType(preset.fxType ?? 'none')
      setPresetTriggerCount((c) => c + 1)
      setManualShapes({ ...preset.shapes })
      setManualHead({
        pitch: preset.head?.pitch ?? 0,
        yaw: preset.head?.yaw ?? 0,
        roll: preset.head?.roll ?? 0,
        gazeX: preset.head?.gazeX ?? 0,
        gazeY: preset.head?.gazeY ?? 0,
      })
    },
    [tracker]
  )

  const handleResetConfig = useCallback(() => {
    setConfig({ ...DEFAULT_CONFIG, ...LOCKED_SKIN, tattoos: [] })
    setSelectedTattooId(null)
    handleSelectPreset('neutral')
    setCameraView('threeQuarter')
    setCameraViewTrigger((c) => c + 1)
    showToast('Reset Fetumoji')
  }, [handleSelectPreset, showToast])

  const handleApplyVibe = useCallback(
    (vibe: StyleVibe) => {
      const nextTattoos = vibe.patch.tattoos ? vibe.patch.tattoos.map((t) => ({ ...t })) : []
      setConfig({
        ...DEFAULT_CONFIG,
        ...vibe.patch,
        tattoos: nextTattoos,
        ...LOCKED_SKIN,
        bgMode: 'studio',
      })
      setSelectedTattooId(nextTattoos[0]?.id ?? null)
      handleSelectPreset(vibe.presetId)
      showToast(`${vibe.emoji} ${vibe.label} Vibe`)
    },
    [handleSelectPreset, showToast]
  )

  const handleRandomize = useCallback(() => {
    const { config: rndCfg, presetId } = generateRandomLook()
    setConfig({ ...rndCfg, ...LOCKED_SKIN, bgMode: 'studio' })
    setSelectedTattooId(rndCfg.tattoos[0]?.id ?? null)
    handleSelectPreset(presetId)
    showToast('🎲 Surprise Look!')
  }, [handleSelectPreset, showToast])

  // Universal draggable tattoo stamp handlers
  const handleAddTattoo = useCallback((kind: UniversalTattooKind) => {
    setConfig((prev) => {
      const stamp = createTattooStamp(kind, prev.tattooColor, prev.tattoos.length)
      const next = [...prev.tattoos, stamp].slice(-6)
      setSelectedTattooId(stamp.id)
      return { ...prev, tattoos: next }
    })
  }, [])

  const handleUpdateTattoo = useCallback((id: string, patch: Partial<TattooStamp>) => {
    setConfig((prev) => ({
      ...prev,
      tattoos: prev.tattoos.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }))
  }, [])

  const handleMoveTattoo = useCallback((id: string, u: number, v: number) => {
    setConfig((prev) => ({
      ...prev,
      tattoos: prev.tattoos.map((t) => (t.id === id ? { ...t, u, v } : t)),
    }))
  }, [])

  const handleRemoveTattoo = useCallback((id: string) => {
    setConfig((prev) => {
      const next = prev.tattoos.filter((t) => t.id !== id)
      setSelectedTattooId((cur) => (cur === id ? next[next.length - 1]?.id ?? null : cur))
      return { ...prev, tattoos: next }
    })
  }, [])

  const handleClearTattoos = useCallback(() => {
    setConfig((prev) => ({ ...prev, tattoos: [] }))
    setSelectedTattooId(null)
  }, [])

  const handleChangeManualShape = useCallback((key: string, value: number) => {
    setActivePresetId('custom')
    setAnimStyle('calm')
    setFxType('none')
    setManualShapes((prev) => ({ ...prev, [key]: value }))
  }, [])

  const handleToggleLive = useCallback(() => {
    if (tracker.isActive) {
      tracker.stop()
    } else {
      tracker.start()
    }
  }, [tracker])

  const handleSelectCameraView = useCallback((view: CameraAnglePreset) => {
    setCameraView(view)
    setCameraViewTrigger((c) => c + 1)
  }, [])

  const handleExportSticker = useCallback(
    async (dieCutOutline: boolean) => {
      setExportMenuOpen(false)
      const dataUrl = await exporterRef.current?.exportPng({ scale: 2, dieCutOutline })
      if (!dataUrl) return
      const suffix = dieCutOutline ? 'diecut' : 'sticker'
      triggerDownload(dataUrl, `fetumoji-${activePresetId}-${suffix}.png`)
      showToast(dieCutOutline ? 'Saved die-cut sticker (2×)' : 'Saved transparent PNG (2×)')
    },
    [activePresetId, showToast]
  )

  const handleExportSquarePfp = useCallback(async () => {
    setExportMenuOpen(false)
    const dataUrl = await exporterRef.current?.exportPng({
      scale: 2,
      squarePfpBg: config.bgColor,
    })
    if (!dataUrl) return
    triggerDownload(dataUrl, `fetumoji-ig-pfp-${activePresetId}.png`)
    showToast('Saved Instagram PFP (1080×1080)')
  }, [activePresetId, config.bgColor, showToast])

  const handleRecordTurntable = useCallback(async () => {
    setExportMenuOpen(false)
    if (isRecording) return
    setIsRecording(true)
    showToast('Recording 360° turntable...')
    try {
      const blob = await exporterRef.current?.recordTurntable({
        durationMs: 3600,
        bgColor: config.bgColor,
      })
      if (blob) {
        const url = URL.createObjectURL(blob)
        triggerDownload(url, `fetumoji-360-${activePresetId}.webm`)
        window.setTimeout(() => URL.revokeObjectURL(url), 5000)
        showToast('Saved 360° turntable video')
      } else {
        showToast('Video recording unsupported in this browser')
      }
    } finally {
      setIsRecording(false)
    }
  }, [activePresetId, config.bgColor, isRecording, showToast])

  return (
    <div
      className="relative h-full w-full overflow-hidden transition-colors duration-300"
      style={{ background: backdropInfo.bg }}
    >
      {/* Full-Viewport Locked 3D Stage — NEVER resizes or jumps when drawer expands/collapses! */}
      <main className="absolute inset-0 h-full w-full overflow-hidden">
        <MemojiScene
          config={config}
          manualShapes={manualShapes}
          manualHead={manualHead}
          animStyle={animStyle}
          fxType={fxType}
          presetTriggerCount={presetTriggerCount}
          cameraView={cameraView}
          cameraViewTrigger={cameraViewTrigger}
          isLive={tracker.isActive}
          liveShapesRef={tracker.liveShapesRef}
          liveHeadRef={tracker.liveHeadRef}
          selectedTattooId={selectedTattooId}
          isTattooTab={activeCategory === 'tattoos'}
          isDraggingTattoo={isDraggingTattoo}
          onSelectTattoo={setSelectedTattooId}
          onMoveTattoo={handleMoveTattoo}
          onDraggingTattooChange={setIsDraggingTattoo}
          onRegisterExporter={(exporter) => {
            exporterRef.current = exporter
          }}
        />
      </main>

      {/* Interactive Instagram Profile Picture Circle Clip Preview + Animated Instagram Story Gradient Ring */}
      {igPreview && (
        <>
          <div
            className="pointer-events-none fixed inset-0 z-[15] flex items-center justify-center"
            style={{ paddingBottom: Math.max(90, drawerHeight * 0.72) }}
          >
            {/* Animated Instagram Story Conic-Gradient Ring framing the FULL Fetumoji head! */}
            <div
              className="relative rounded-full"
              style={{
                width: 'min(80vw, calc(100vh - 285px), 640px)',
                height: 'min(80vw, calc(100vh - 285px), 640px)',
                boxShadow: '0 0 0 9999px rgba(10, 12, 18, 0.62)',
              }}
            >
              {/* Spinning Instagram Story gradient outer ring (masked hollow so center stays 100% clear!) */}
              <div
                className="ig-story-gradient-spin absolute -inset-[12px] rounded-full"
                style={{
                  WebkitMask:
                    'radial-gradient(farthest-side, transparent calc(100% - 7.5px), #000 calc(100% - 7px))',
                  mask: 'radial-gradient(farthest-side, transparent calc(100% - 7.5px), #000 calc(100% - 7px))',
                }}
              />
              {/* Crisp authentic Instagram separator gap between circular photo & animated Story ring */}
              <div
                className="absolute -inset-[4px] rounded-full"
                style={{
                  border: backdropInfo.isDark
                    ? '4px solid rgba(18, 20, 28, 0.94)'
                    : '4px solid rgba(255, 255, 255, 0.96)',
                }}
              />
            </div>
          </div>

          {/* Crisp high-contrast floating preview toolbar above the dim scrim */}
          <div className="pointer-events-none fixed inset-x-0 top-14 z-30 flex justify-center px-4">
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-[#1D1D1F]/90 py-1.5 pl-3.5 pr-1.5 text-[11px] font-semibold text-white shadow-xl ring-1 ring-white/15 backdrop-blur-xl">
              <span className="h-2 w-2 rounded-full bg-gradient-to-tr from-[#feda75] via-[#d62976] to-[#4f5bd5]" />
              <span>Instagram PFP Preview</span>
              <span className="hidden text-white/45 sm:inline">• Drag or zoom to frame</span>
              <button
                onClick={handleExportSquarePfp}
                className="ml-1 rounded-full bg-white/18 px-2.5 py-0.5 text-[11px] font-semibold text-white transition hover:bg-white/28"
              >
                Save 1080px
              </button>
              <button
                onClick={() => setIgPreview(false)}
                title="Close Instagram preview"
                className="flex h-5 w-5 items-center justify-center rounded-full bg-white/14 text-white/90 transition hover:bg-white/28 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Minimal iOS Navigation Bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 py-3.5">
        {/* Left: Reset + Quick Any-Color BG + Surprise Me Randomizer */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            onClick={handleResetConfig}
            title="Reset to Pure default"
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium backdrop-blur-xl transition ${
              backdropInfo.isDark || igPreview
                ? 'bg-white/14 text-white hover:bg-white/24'
                : 'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.09]'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <label
            title="Change studio background color"
            className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium backdrop-blur-xl transition ${
              backdropInfo.isDark || igPreview
                ? 'bg-white/14 text-white hover:bg-white/24'
                : 'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.09]'
            }`}
          >
            <span
              className="flex h-4 w-4 items-center justify-center rounded-full border border-black/15 shadow-inner"
              style={{ background: config.bgColor }}
            >
              <Pipette
                className={`h-2.5 w-2.5 ${backdropInfo.isDark ? 'text-white' : 'text-[#1D1D1F]'}`}
              />
            </span>
            <span className="hidden sm:inline">BG</span>
            <input
              type="color"
              value={config.bgColor}
              onChange={(e) => handleChangeConfig({ bgColor: e.target.value })}
              className="sr-only"
            />
          </label>

          <button
            onClick={handleRandomize}
            title="Surprise Me — randomize full look"
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold backdrop-blur-xl transition active:scale-95 ${
              backdropInfo.isDark || igPreview
                ? 'bg-white/16 text-white hover:bg-white/26'
                : 'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.10]'
            }`}
          >
            <Dices className="h-3.5 w-3.5 text-[#AF52DE]" />
            <span className="hidden md:inline">Surprise</span>
          </button>
        </div>

        {/* Center: Live Face Tracking Pill */}
        <button
          onClick={handleToggleLive}
          disabled={tracker.isLoading}
          className={`pointer-events-auto flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] font-semibold shadow-sm backdrop-blur-xl transition ${
            tracker.isActive
              ? 'bg-[#34C759] text-white shadow-[#34C759]/30'
              : backdropInfo.isDark || igPreview
                ? 'bg-white/16 text-white hover:bg-white/26'
                : 'bg-white/90 text-[#1D1D1F] ring-1 ring-black/[0.06] hover:bg-white'
          }`}
        >
          {tracker.isActive ? (
            <>
              <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
              <span>Live</span>
              <CameraOff className="ml-0.5 h-3.5 w-3.5" />
            </>
          ) : (
            <>
              <Camera className="h-3.5 w-3.5 text-[#007AFF]" />
              <span>{tracker.isLoading ? 'Starting...' : 'Live Camera'}</span>
            </>
          )}
        </button>

        {/* Right: Quick 360° Silhouette Switcher + Apple Export Menu */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div
            className={`hidden items-center rounded-full p-0.5 text-[11px] font-semibold backdrop-blur-xl sm:flex ${
              backdropInfo.isDark || igPreview
                ? 'bg-white/14 text-white/85'
                : 'bg-black/[0.05] text-[#6e6e73]'
            }`}
          >
            {(
              [
                { id: 'threeQuarter', label: '3/4' },
                { id: 'front', label: 'Front' },
                { id: 'back', label: 'Back' },
              ] as { id: CameraAnglePreset; label: string }[]
            ).map((v) => (
              <button
                key={v.id}
                onClick={() => handleSelectCameraView(v.id)}
                className={`rounded-full px-2.5 py-1 transition ${
                  cameraView === v.id
                    ? 'bg-white text-[#1D1D1F] shadow-sm'
                    : 'hover:opacity-100'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          <div ref={exportMenuRef} className="relative">
            <button
              onClick={() => setExportMenuOpen((o) => !o)}
              disabled={isRecording}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold text-white shadow-sm transition active:scale-95 ${
                isRecording
                  ? 'bg-[#FF3B30] shadow-[#FF3B30]/30'
                  : 'bg-[#007AFF] shadow-[#007AFF]/25 hover:bg-[#0071E3]'
              }`}
            >
              {isRecording ? (
                <>
                  <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                  <span>360°...</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  <span>Export</span>
                  <ChevronDown className="h-3 w-3 opacity-80" />
                </>
              )}
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 mt-2 w-56 origin-top-right overflow-hidden rounded-2xl border border-black/[0.08] bg-white/95 p-1.5 shadow-xl backdrop-blur-2xl">
                <button
                  onClick={() => handleExportSticker(false)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.05]"
                >
                  <ImageIcon className="h-4 w-4 text-[#007AFF]" />
                  <div>
                    <div>Transparent PNG</div>
                    <div className="text-[10px] text-[#86868B]">2× Hi-Res alpha sticker</div>
                  </div>
                </button>

                <button
                  onClick={() => handleExportSticker(true)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.05]"
                >
                  <Sparkles className="h-4 w-4 text-[#AF52DE]" />
                  <div>
                    <div>Die-Cut Sticker</div>
                    <div className="text-[10px] text-[#86868B]">Crisp white vinyl outline</div>
                  </div>
                </button>

                <button
                  onClick={handleExportSquarePfp}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.05]"
                >
                  <Circle className="h-4 w-4 text-[#d62976]" />
                  <div>
                    <div>Instagram PFP (1:1)</div>
                    <div className="text-[10px] text-[#86868B]">1080×1080 circle-ready PNG</div>
                  </div>
                </button>

                <div className="my-1 h-px bg-black/[0.06]" />

                <button
                  onClick={handleRecordTurntable}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.05]"
                >
                  <Film className="h-4 w-4 text-[#FF9500]" />
                  <div>
                    <div>360° Turntable Video</div>
                    <div className="text-[10px] text-[#86868B]">Smooth 60fps WebM orbit</div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Compact PiP Camera Feed when Live */}
      <div
        style={{ bottom: drawerHeight + 64 }}
        className={`absolute left-4 z-10 overflow-hidden rounded-2xl border border-white/60 bg-black shadow-xl transition-all duration-300 ${
          tracker.isActive
            ? 'h-24 w-32 scale-100 opacity-100'
            : 'pointer-events-none h-0 w-0 scale-90 opacity-0'
        }`}
      >
        <video
          ref={tracker.videoRef}
          playsInline
          muted
          className="h-full w-full -scale-x-100 object-cover"
        />
      </div>

      {/* Camera error banner */}
      {tracker.error && (
        <div className="absolute left-1/2 top-14 z-20 -translate-x-1/2 rounded-full bg-[#FF3B30] px-4 py-1.5 text-xs font-medium text-white shadow-lg">
          {tracker.error}
        </div>
      )}

      {/* Slim Floating 14-Expression Strip gliding smoothly above the overlay dock */}
      <div
        style={{ bottom: drawerHeight + 10 }}
        className="pointer-events-none absolute inset-x-0 z-20 flex flex-col items-center gap-1.5 px-4 transition-[bottom] duration-200 ease-out"
      >
        {hoveredPresetLabel && (
          <div className="rounded-full bg-[#1D1D1F]/88 px-2.5 py-0.5 text-[11px] font-semibold tracking-tight text-white shadow-md backdrop-blur-xl">
            {hoveredPresetLabel}
          </div>
        )}

        <div
          className={`no-scrollbar pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full p-1 shadow-sm backdrop-blur-2xl ${
            backdropInfo.isDark || igPreview
              ? 'bg-white/16 ring-1 ring-white/18'
              : 'bg-white/80 ring-1 ring-black/[0.06]'
          }`}
          onMouseLeave={() => setHoveredPresetLabel(null)}
        >
          {EXPRESSION_PRESETS.map((preset) => {
            const active = !tracker.isActive && activePresetId === preset.id
            return (
              <button
                key={preset.id}
                title={preset.label}
                onMouseEnter={() => setHoveredPresetLabel(preset.label)}
                onFocus={() => setHoveredPresetLabel(preset.label)}
                onBlur={() => setHoveredPresetLabel(null)}
                onClick={() => handleSelectPreset(preset.id)}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base transition-all ${
                  active
                    ? 'scale-105 bg-[#007AFF] shadow-sm'
                    : backdropInfo.isDark || igPreview
                      ? 'hover:bg-white/18'
                      : 'hover:bg-black/[0.06]'
                }`}
              >
                <span className="leading-none">{preset.emoji}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div className="pointer-events-none absolute left-1/2 top-14 z-30 -translate-x-1/2 rounded-full bg-[#1D1D1F] px-4 py-2 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Overlaid Bottom-Hugging Apple Customizer Dock (NEVER resizes 3D canvas!) */}
      <CustomizerPanel
        config={config}
        onChangeConfig={handleChangeConfig}
        manualShapes={manualShapes}
        onChangeManualShape={handleChangeManualShape}
        isLive={tracker.isActive}
        onApplyVibe={handleApplyVibe}
        onRandomize={handleRandomize}
        activeCategory={activeCategory}
        onChangeCategory={setActiveCategory}
        selectedTattooId={selectedTattooId}
        onSelectTattoo={setSelectedTattooId}
        onAddTattoo={handleAddTattoo}
        onUpdateTattoo={handleUpdateTattoo}
        onRemoveTattoo={handleRemoveTattoo}
        onClearTattoos={handleClearTattoos}
        igPreview={igPreview}
        onToggleIgPreview={() => setIgPreview((p) => !p)}
        drawerRef={drawerRef}
      />
    </div>
  )
}
