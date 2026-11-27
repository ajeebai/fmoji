import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Camera,
  CameraOff,
  ChevronDown,
  Dices,
  Download,
  Film,
  Image as ImageIcon,
  Pipette,
  RotateCcw,
  Sparkles,
} from 'lucide-react'
import { DEFAULT_CONFIG, EXPRESSION_PRESETS, generateRandomLook } from './presets'
import {
  AnimeFxType,
  BlendshapeMap,
  CameraAnglePreset,
  CartoonAnimStyle,
  HeadTransform,
  MemojiConfig,
  SavedLook,
  SceneExporter,
  StyleVibe,
} from './types'
import { buildBackdropCss } from './utils/color'
import { loadSavedLooks, persistSavedLooks, triggerDownload } from './utils/exportStudio'
import { useFaceTracker } from './hooks/useFaceTracker'
import { MemojiScene } from './components/MemojiScene'
import { CustomizerPanel } from './components/CustomizerPanel'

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
  const [savedLooks, setSavedLooks] = useState<SavedLook[]>(() => loadSavedLooks())
  const [toast, setToast] = useState<string | null>(null)

  const exporterRef = useRef<SceneExporter | null>(null)
  const exportMenuRef = useRef<HTMLDivElement>(null)
  const tracker = useFaceTracker()

  const backdropInfo = buildBackdropCss(config.bgMode, config.bgColor)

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
    setConfig((prev) => ({ ...prev, ...patch }))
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
    setConfig(DEFAULT_CONFIG)
    handleSelectPreset('neutral')
    setCameraView('threeQuarter')
    setCameraViewTrigger((c) => c + 1)
    showToast('Reset Fetumoji')
  }, [handleSelectPreset, showToast])

  const handleApplyVibe = useCallback(
    (vibe: StyleVibe) => {
      setConfig({ ...DEFAULT_CONFIG, ...vibe.patch })
      handleSelectPreset(vibe.presetId)
      showToast(`${vibe.emoji} ${vibe.label} Vibe`)
    },
    [handleSelectPreset, showToast]
  )

  const handleRandomize = useCallback(() => {
    const { config: rndCfg, presetId } = generateRandomLook()
    setConfig(rndCfg)
    handleSelectPreset(presetId)
    showToast('🎲 Surprise Look!')
  }, [handleSelectPreset, showToast])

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

  const handleRecordTurntable = useCallback(async () => {
    setExportMenuOpen(false)
    if (isRecording) return
    setIsRecording(true)
    showToast('Recording 360° turntable...')
    try {
      const blob = await exporterRef.current?.recordTurntable({
        durationMs: 3600,
        bgColor: config.bgMode === 'transparent' ? '#f2f3f7' : config.bgColor,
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
  }, [activePresetId, config.bgColor, config.bgMode, isRecording, showToast])

  const handleSaveLook = useCallback(() => {
    const preset = EXPRESSION_PRESETS.find((p) => p.id === activePresetId)
    const nextLook: SavedLook = {
      id: `look_${Date.now()}`,
      name: `Look ${savedLooks.length + 1}`,
      emoji: preset?.emoji ?? '✨',
      presetId: activePresetId,
      config: { ...config },
      createdAt: Date.now(),
    }
    const next = [nextLook, ...savedLooks].slice(0, 6)
    setSavedLooks(next)
    persistSavedLooks(next)
    showToast(`Saved "${nextLook.name}"`)
  }, [activePresetId, config, savedLooks, showToast])

  const handleLoadLook = useCallback(
    (look: SavedLook) => {
      setConfig({ ...DEFAULT_CONFIG, ...look.config })
      if (look.presetId && look.presetId !== 'custom') {
        handleSelectPreset(look.presetId)
      }
      showToast(`Loaded "${look.name}"`)
    },
    [handleSelectPreset, showToast]
  )

  const handleDeleteLook = useCallback(
    (id: string) => {
      const next = savedLooks.filter((l) => l.id !== id)
      setSavedLooks(next)
      persistSavedLooks(next)
    },
    [savedLooks]
  )

  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden transition-colors duration-300"
      style={{ background: backdropInfo.bg }}
    >
      {/* Spacious Hero Animoji Stage */}
      <main className="relative flex-1 overflow-hidden">
        {/* Minimal iOS Navigation Bar */}
        <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 py-3.5">
          {/* Left: Reset + Quick Any-Color BG + Surprise Me Randomizer */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              onClick={handleResetConfig}
              title="Reset to Pure default"
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium backdrop-blur-xl transition ${
                backdropInfo.isDark
                  ? 'bg-white/12 text-white hover:bg-white/22'
                  : 'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.09]'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>

            <label
              title="Change background to any color"
              className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium backdrop-blur-xl transition ${
                backdropInfo.isDark
                  ? 'bg-white/12 text-white hover:bg-white/22'
                  : 'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.09]'
              }`}
            >
              <span
                className="flex h-4 w-4 items-center justify-center rounded-full border border-black/15 shadow-inner"
                style={{
                  background:
                    config.bgMode === 'transparent'
                      ? 'conic-gradient(#ff3b30, #ff9500, #ffcc00, #34c759, #007aff, #af52de, #ff3b30)'
                      : config.bgColor,
                }}
              >
                <Pipette
                  className={`h-2.5 w-2.5 ${backdropInfo.isDark ? 'text-white' : 'text-[#1D1D1F]'}`}
                />
              </span>
              <span className="hidden sm:inline">BG</span>
              <input
                type="color"
                value={config.bgColor}
                onChange={(e) =>
                  handleChangeConfig({
                    bgColor: e.target.value,
                    bgMode: config.bgMode === 'transparent' ? 'studio' : config.bgMode,
                  })
                }
                className="sr-only"
              />
            </label>

            <button
              onClick={handleRandomize}
              title="Surprise Me — randomize full look"
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold backdrop-blur-xl transition active:scale-95 ${
                backdropInfo.isDark
                  ? 'bg-white/14 text-white hover:bg-white/24'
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
                : backdropInfo.isDark
                  ? 'bg-white/15 text-white hover:bg-white/25'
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
                backdropInfo.isDark
                  ? 'bg-white/12 text-white/80'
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

        {/* 3D Grounded Chibi Animoji Canvas */}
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
          onRegisterExporter={(exporter) => {
            exporterRef.current = exporter
          }}
        />

        {/* Compact PiP Camera Feed when Live */}
        <div
          className={`absolute bottom-14 left-4 z-10 overflow-hidden rounded-2xl border border-white/60 bg-black shadow-xl transition-all duration-300 ${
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

        {/* Slim Floating 14-Expression Strip + Crisp Hover Label Pill */}
        <div className="pointer-events-none absolute inset-x-0 bottom-2.5 z-10 flex flex-col items-center gap-1.5 px-4">
          {hoveredPresetLabel && (
            <div className="rounded-full bg-[#1D1D1F]/88 px-2.5 py-0.5 text-[11px] font-semibold tracking-tight text-white shadow-md backdrop-blur-xl">
              {hoveredPresetLabel}
            </div>
          )}

          <div
            className={`no-scrollbar pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full p-1 shadow-sm backdrop-blur-2xl ${
              backdropInfo.isDark
                ? 'bg-white/15 ring-1 ring-white/15'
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
                      : backdropInfo.isDark
                        ? 'hover:bg-white/15'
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
          <div className="pointer-events-none absolute left-1/2 top-14 z-20 -translate-x-1/2 rounded-full bg-[#1D1D1F] px-4 py-2 text-xs font-semibold text-white shadow-lg">
            {toast}
          </div>
        )}
      </main>

      {/* Compact Bottom-Hugging Apple Customizer Dock */}
      <CustomizerPanel
        config={config}
        onChangeConfig={handleChangeConfig}
        manualShapes={manualShapes}
        onChangeManualShape={handleChangeManualShape}
        isLive={tracker.isActive}
        savedLooks={savedLooks}
        onSaveLook={handleSaveLook}
        onLoadLook={handleLoadLook}
        onDeleteLook={handleDeleteLook}
        onApplyVibe={handleApplyVibe}
        onRandomize={handleRandomize}
      />
    </div>
  )
}
