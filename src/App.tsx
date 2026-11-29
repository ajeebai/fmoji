import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  CameraOff,
  Crosshair,
  ChevronDown,
  Download,
  Film,
  Image as ImageIcon,
  Sparkles,
  X,
} from 'lucide-react'
import {
  DEFAULT_CONFIG,
  EXPRESSION_PRESETS,
  LOCKED_SKIN,
  STYLE_VIBES,
  createTattooStamp,
  generateRandomLook,
} from './presets'
import {
  BlendshapeMap,
  CameraAnglePreset,
  HeadTransform,
  MemojiConfig,
  SceneExporter,
  StyleVibe,
  TattooAnchor,
  TattooStamp,
  UniversalTattooKind,
} from './types'
import { buildBackdropCss } from './utils/color'
import { triggerDownload } from './utils/exportStudio'
import { type LookSnapshot, NEUTRAL_HEAD, readStudio, watchNamedLooks, writeCurrentLook, writeNamedLook } from './utils/savedLooks'
import { useFaceTracker } from './hooks/useFaceTracker'
import { useServiceBell } from './hooks/useServiceBell'
import { MemojiScene } from './components/MemojiScene'
import type { SpeechDrive } from './speech/visemes'
import { CategoryId, CustomizerPanel } from './components/CustomizerPanel'

interface TattooSnapshot {
  stamps: TattooStamp[]
  selectedId: string | null
}

export default function App() {
  const [initialStudio] = useState(readStudio)
  const [namedLooks, setNamedLooks] = useState(initialStudio.looks)
  const [config, setConfig] = useState<MemojiConfig>(initialStudio.current.config)
  const [activePresetId, setActivePresetId] = useState(initialStudio.current.presetId)
  const preset = EXPRESSION_PRESETS.find(({ id }) => id === activePresetId)
  const animStyle = preset?.animStyle ?? 'calm'
  const fxType = preset?.fxType ?? 'none'
  const [presetTriggerCount, setPresetTriggerCount] = useState(0)
  const [cameraView, setCameraView] = useState(initialStudio.current.cameraView)
  const [cameraViewTrigger, setCameraViewTrigger] = useState(0)
  const [manualShapes, setManualShapes] = useState<BlendshapeMap>(initialStudio.current.shapes)
  const [manualHead, setManualHead] = useState<HeadTransform>(initialStudio.current.head)
  const [hoveredPresetLabel, setHoveredPresetLabel] = useState<string | null>(null)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [exportTask, setExportTask] = useState<'still' | 'video' | null>(null)
  const exportTaskRef = useRef(false)
  const [toast, setToast] = useState<string | null>(null)
  const [drawerHeight, setDrawerHeight] = useState<number>(138)

  // Draggable surface tattoo state & Instagram Profile Picture Circle Preview state
  const [activeCategory, setActiveCategory] = useState<CategoryId>('headwear')
  const [selectedTattooId, setSelectedTattooId] = useState<string | null>(config.tattoos[0]?.id ?? null)
  const [tattooHistory, setTattooHistory] = useState<TattooSnapshot[]>([])
  const lastTattooEdit = useRef<{ group: string; time: number } | null>(null)
  const tattooSnapshot = useRef<TattooSnapshot>({ stamps: config.tattoos, selectedId: null })
  tattooSnapshot.current = { stamps: config.tattoos, selectedId: selectedTattooId }
  const [igPreview, setIgPreview] = useState(false)

  const exporterRef = useRef<SceneExporter | null>(null)
  const exportMenuRef = useRef<HTMLDivElement>(null)
  const pfpCircleRef = useRef<HTMLDivElement>(null)
  const drawerRef = useRef<HTMLElement>(null)
  const toastTimer = useRef<number | null>(null)
  const tracker = useFaceTracker()
  const speechRef = useRef<SpeechDrive | null>(null)
  const bell = useServiceBell(config.serviceBell)

  const [wardrobeThumbnails, setWardrobeThumbnails] = useState<Record<string, string>>({})
  const storeWardrobeThumbnail = useCallback((key: string, image: string) => {
    setWardrobeThumbnails((previous) => ({ ...previous, [key]: image }))
  }, [])
  const activeVibeId = useMemo(() => {
    const current = JSON.stringify(config)
    return STYLE_VIBES.find(({ patch, presetId }) =>
      presetId === activePresetId &&
      JSON.stringify({ ...DEFAULT_CONFIG, ...patch, ...LOCKED_SKIN, bgMode: 'studio' }) === current,
    )?.id ?? null
  }, [config, activePresetId])

  const backdropInfo = buildBackdropCss('studio', config.bgColor)
  const currentLook = useMemo<LookSnapshot>(() => ({
    config, presetId: activePresetId, shapes: manualShapes, head: manualHead, cameraView,
  }), [config, activePresetId, manualShapes, manualHead, cameraView])
  useEffect(() => {
    writeCurrentLook(currentLook)
  }, [currentLook])
  useEffect(() => watchNamedLooks(setNamedLooks), [])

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
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    setToast(msg)
    toastTimer.current = window.setTimeout(() => setToast(null), 4200)
  }, [])
  useEffect(() => () => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
  }, [])

  const handleChangeConfig = useCallback((patch: Partial<MemojiConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch, ...LOCKED_SKIN, bgMode: 'studio' }))
    if (patch.headwear === 'windUpKey') {
      setCameraView('back')
      setCameraViewTrigger((count) => count + 1)
    }
  }, [])

  const handleRingBell = () => {
    speechRef.current?.stop()
    if (tracker.isActive || tracker.isLoading) tracker.stop()
    bell.ring()
  }

  const handleBlowBubble = () => {
    bell.stop()
    if (tracker.isActive || tracker.isLoading) tracker.stop()
    setActivePresetId('custom')
    setPresetTriggerCount((count) => count + 1)
    setManualShapes({ cheekPuff: 1, mouthPucker: 0.74, mouthFunnel: 0.10, browOuterUpLeft: 0.24 })
    setManualHead({ ...NEUTRAL_HEAD, yaw: 0.10, roll: -0.035, gazeX: -0.14, gazeY: -0.18 })
  }

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      if (tracker.isActive || tracker.isLoading) tracker.stop()
      const preset = EXPRESSION_PRESETS.find((p) => p.id === presetId)
      if (!preset) return
      setActivePresetId(presetId)
      setPresetTriggerCount((c) => c + 1)
      setManualShapes({ ...preset.shapes })
      setManualHead({ ...NEUTRAL_HEAD, ...preset.head })
    },
    [tracker]
  )

  const handleSaveLook = (name: string) => {
    if (!name) return 'Enter a name for this look.'
    const look: LookSnapshot = tracker.status === 'tracking' ? {
      ...currentLook,
      presetId: 'custom',
      shapes: { ...tracker.liveShapesRef.current },
      head: { ...tracker.liveHeadRef.current },
    } : currentLook
    const problem = writeNamedLook({ name, look })
    if (problem) return problem
    setNamedLooks(readStudio().looks)
    showToast(`Saved ${name}`)
    return null
  }

  const handleLoadLook = (name: string) => {
    const saved = namedLooks.find((entry) => entry.name === name)
    if (!saved) return
    if (tracker.isActive || tracker.isLoading) tracker.stop()
    const look = saved.look
    setTattooHistory([])
    lastTattooEdit.current = null
    setConfig(look.config)
    setSelectedTattooId(look.config.tattoos[0]?.id ?? null)
    setManualShapes(look.shapes)
    setManualHead(look.head)
    setActivePresetId(look.presetId)
    setPresetTriggerCount((count) => count + 1)
    setCameraView(look.cameraView)
    setCameraViewTrigger((count) => count + 1)
    showToast(`Opened ${name}`)
  }

  const handleResetConfig = useCallback(() => {
    setTattooHistory([])
    lastTattooEdit.current = null
    setConfig({ ...DEFAULT_CONFIG, ...LOCKED_SKIN, tattoos: [] })
    setSelectedTattooId(null)
    handleSelectPreset('neutral')
    setCameraView('threeQuarter')
    setCameraViewTrigger((c) => c + 1)
    showToast('Reset Fetumoji')
  }, [handleSelectPreset, showToast])

  const handleApplyVibe = useCallback(
    (vibe: StyleVibe) => {
      setTattooHistory([])
      lastTattooEdit.current = null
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
    setTattooHistory([])
    lastTattooEdit.current = null
    const { config: rndCfg, presetId } = generateRandomLook()
    setConfig({ ...rndCfg, ...LOCKED_SKIN, bgMode: 'studio' })
    setSelectedTattooId(rndCfg.tattoos[0]?.id ?? null)
    handleSelectPreset(presetId)
    showToast('🎲 Surprise Look!')
  }, [handleSelectPreset, showToast])

  const applyTattooSnapshot = useCallback((snapshot: TattooSnapshot) => {
    tattooSnapshot.current = snapshot
    setConfig((previous) => ({ ...previous, tattoos: snapshot.stamps }))
    setSelectedTattooId(snapshot.selectedId)
  }, [])

  const commitTattooEdit = useCallback((snapshot: TattooSnapshot, group?: string) => {
    const previous = tattooSnapshot.current
    const last = lastTattooEdit.current
    const time = performance.now()
    if (!group || last?.group !== group || time - last.time > 450) {
      setTattooHistory((history) => [...history.slice(-29), previous])
    }
    lastTattooEdit.current = group ? { group, time } : null
    applyTattooSnapshot(snapshot)
  }, [applyTattooSnapshot])

  const handleUndoTattoo = useCallback(() => {
    const previous = tattooHistory[tattooHistory.length - 1]
    if (!previous) return
    lastTattooEdit.current = null
    setTattooHistory(tattooHistory.slice(0, -1))
    applyTattooSnapshot(previous)
  }, [tattooHistory, applyTattooSnapshot])

  useEffect(() => {
    if (activeCategory !== 'tattoos' || igPreview) return
    const undo = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.key.toLowerCase() !== 'z') return
      if (event.target instanceof HTMLInputElement && event.target.type !== 'range') return
      if (!tattooHistory.length) return
      event.preventDefault()
      handleUndoTattoo()
    }
    window.addEventListener('keydown', undo)
    return () => window.removeEventListener('keydown', undo)
  }, [activeCategory, igPreview, handleUndoTattoo, tattooHistory.length])

  const handleAddTattoo = useCallback((kind: UniversalTattooKind) => {
    const { stamps } = tattooSnapshot.current
    const stamp = createTattooStamp(kind, config.tattooColor, stamps.length)
    commitTattooEdit({ stamps: [...stamps, stamp].slice(-6), selectedId: stamp.id })
  }, [config.tattooColor, commitTattooEdit])

  const handleUpdateTattoo = useCallback((id: string, patch: Partial<TattooStamp>) => {
    const { stamps, selectedId } = tattooSnapshot.current
    const current = stamps.find((stamp) => stamp.id === id)
    if (!current || Object.entries(patch).every(([key, value]) => current[key as keyof TattooStamp] === value)) return
    const slider = 'size' in patch ? 'size' : 'rotation' in patch ? 'rotation' : null
    commitTattooEdit({
      stamps: stamps.map((stamp) => stamp.id === id ? { ...stamp, ...patch } : stamp),
      selectedId,
    }, slider ? `${id}:${slider}` : undefined)
  }, [commitTattooEdit])

  const handleMoveTattoo = useCallback((id: string, anchor: TattooAnchor) => {
    handleUpdateTattoo(id, { anchor })
  }, [handleUpdateTattoo])

  const handleRemoveTattoo = useCallback((id: string) => {
    const current = tattooSnapshot.current
    const stamps = current.stamps.filter((stamp) => stamp.id !== id)
    commitTattooEdit({
      stamps,
      selectedId: current.selectedId === id ? stamps[stamps.length - 1]?.id ?? null : current.selectedId,
    })
  }, [commitTattooEdit])

  const handleClearTattoos = useCallback(() => {
    commitTattooEdit({ stamps: [], selectedId: null })
  }, [commitTattooEdit])

  const handleChangeManualShape = useCallback((key: string, value: number) => {
    setActivePresetId('custom')
    setManualShapes((prev) => ({ ...prev, [key]: value }))
  }, [])

  const handleToggleLive = useCallback(() => {
    if (tracker.isActive || tracker.isLoading) {
      tracker.stop()
    } else {
      speechRef.current?.stop()
      bell.stop()
      tracker.start()
    }
  }, [tracker, bell.stop])

  const handleSelectCameraView = useCallback((view: CameraAnglePreset) => {
    setCameraView(view)
    setCameraViewTrigger((c) => c + 1)
  }, [])

  const registerExporter = useCallback((exporter: SceneExporter) => {
    exporterRef.current = exporter
  }, [])

  const runExport = useCallback(async (
    task: 'still' | 'video',
    work: (exporter: SceneExporter) => Promise<void>
  ) => {
    if (exportTaskRef.current) return
    const exporter = exporterRef.current
    if (!exporter) {
      showToast('The studio is still loading. Try again in a moment.')
      return
    }
    exportTaskRef.current = true
    setExportTask(task)
    setExportMenuOpen(false)
    try {
      await work(exporter)
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Export failed. Try again.')
    } finally {
      exportTaskRef.current = false
      setExportTask(null)
    }
  }, [showToast])

  const handleExportSticker = (dieCutOutline: boolean) => runExport('still', async (exporter) => {
    const dataUrl = await exporter.exportPng({ scale: 2, dieCutOutline })
    if (!dataUrl) throw new Error('The PNG could not be saved. Try again.')
    const suffix = dieCutOutline ? 'diecut' : 'sticker'
    triggerDownload(dataUrl, `fetumoji-${activePresetId}-${suffix}.png`)
    showToast(dieCutOutline ? 'Saved die-cut sticker (2×)' : 'Saved transparent PNG (2×)')
  })

  const handleExportSquarePfp = () => runExport('still', async (exporter) => {
    const circle = pfpCircleRef.current
    if (!circle) throw new Error('Open the Instagram preview before saving.')
    const dataUrl = await exporter.exportPng({ scale: 2, squarePfp: { circle, bgColor: config.bgColor } })
    if (!dataUrl) throw new Error('The profile picture could not be saved. Try again.')
    triggerDownload(dataUrl, `fetumoji-ig-pfp-${activePresetId}.png`)
    showToast('Saved Instagram PFP (1080×1080)')
  })

  const handleRecordTurntable = () => runExport('video', async (exporter) => {
    const blob = await exporter.recordTurntable({ durationMs: 3600, bgColor: config.bgColor })
    if (!blob) throw new Error('The turntable produced an empty recording. Try again.')
    const url = URL.createObjectURL(blob)
    const extension = blob.type.startsWith('video/mp4') ? 'mp4' : 'webm'
    triggerDownload(url, `fetumoji-360-${activePresetId}.${extension}`)
    window.setTimeout(() => URL.revokeObjectURL(url), 5000)
    showToast('Saved 360° turntable video')
  })

  const canShuffleFace = !igPreview && activeCategory !== 'tattoos' && activeCategory !== 'speech' && !tracker.isActive && !tracker.isLoading

  return (
    <div
      className="studio-shell relative h-full w-full overflow-hidden transition-colors duration-300"
      data-profile-preview={igPreview ? '' : undefined}
      style={{ background: backdropInfo.bg, '--studio-drawer-height': `${drawerHeight}px` } as React.CSSProperties}
    >
      <main className="studio-stage absolute inset-0 overflow-hidden" aria-label="Avatar preview"
        tabIndex={canShuffleFace ? 0 : undefined}
        aria-description={canShuffleFace ? 'Tap the face or press Enter to shuffle the look.' : undefined}
        onKeyDown={(event) => {
          if (!canShuffleFace || event.target !== event.currentTarget || ![' ', 'Enter'].includes(event.key)) return
          event.preventDefault()
          handleRandomize()
        }}>
        <MemojiScene
          config={config}
          lighting={config.lighting}
          pfpCircleRef={igPreview ? pfpCircleRef : null}
          manualShapes={manualShapes}
          manualHead={manualHead}
          animStyle={animStyle}
          fxType={fxType}
          presetTriggerCount={presetTriggerCount}
          cameraView={cameraView}
          cameraViewTrigger={cameraViewTrigger}
          isLive={tracker.status === 'tracking'}
          speechRef={speechRef}
          bellPerformanceRef={bell.performanceRef}
          onRingBell={bell.ready && !igPreview ? handleRingBell : undefined}
          liveShapesRef={tracker.liveShapesRef}
          liveHeadRef={tracker.liveHeadRef}
          selectedTattooId={selectedTattooId}
          isTattooTab={activeCategory === 'tattoos'}
          tattooInteraction={!igPreview}
          onSelectTattoo={setSelectedTattooId}
          onMoveTattoo={handleMoveTattoo}
          onRegisterExporter={registerExporter}
          onWardrobeThumbnail={storeWardrobeThumbnail}
          onShuffle={canShuffleFace ? handleRandomize : undefined}
        />
      </main>

      {/* Interactive Instagram Profile Picture Circle Clip Preview + Animated Instagram Story Gradient Ring */}
      {igPreview && (
        <>
          <div
            className="studio-pfp pointer-events-none fixed inset-x-0 top-[92px] z-[15] flex items-center justify-center"
          >
            {/* Animated Instagram Story Conic-Gradient Ring framing the FULL Fetumoji head! */}
            <div
              id="instagram-pfp-frame"
              ref={pfpCircleRef}
              className="relative rounded-full"
              style={{
                width: 'min(80vw, max(0px, 100cqh - 24px), 640px)',
                aspectRatio: 1,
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
                disabled={exportTask !== null}
                aria-busy={exportTask === 'still'}
                className="ml-1 rounded-full bg-white/18 px-2.5 py-0.5 text-[11px] font-semibold text-white transition hover:bg-white/28"
              >
                {exportTask === 'still' ? 'Saving…' : 'Save 1080px'}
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
      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-end gap-2 px-2 py-2.5 sm:px-4 sm:py-3.5">
        <button
          onClick={handleToggleLive}
          aria-label={tracker.isLoading ? 'Cancel camera startup' : tracker.isActive ? 'Stop live camera' : 'Live Camera'}
          className={`pointer-events-auto flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1.5 text-[12px] font-semibold shadow-sm backdrop-blur-xl transition sm:gap-2 sm:px-3.5 ${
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
              <span>{tracker.isLoading ? 'Starting…' : 'Live'}<span className="hidden sm:inline">{tracker.isLoading ? '' : ' Camera'}</span></span>
            </>
          )}
        </button>

        {/* Right: Quick 360° Silhouette Switcher + Apple Export Menu */}
        <div className="pointer-events-auto flex items-center gap-1 sm:gap-2">
          <select
            aria-label="Camera angle"
            value=""
            onChange={(event) => handleSelectCameraView(event.target.value as CameraAnglePreset)}
            className={`h-8 rounded-full px-1 text-[11px] font-semibold sm:hidden ${
              backdropInfo.isDark || igPreview ? 'bg-[#313239] text-white' : 'bg-white/80 text-[#1D1D1F]'
            }`}
          >
            <option value="" disabled>View</option>
            <option value="threeQuarter">3/4</option>
            <option value="front">Front</option>
            <option value="back">Back</option>
          </select>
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

          <div ref={exportMenuRef} className="relative flex items-stretch rounded-full bg-[#007AFF] shadow-sm">
            <button
              onClick={() => { setExportMenuOpen(false); setIgPreview(true) }}
              disabled={exportTask !== null}
              aria-label="Export"
              aria-busy={exportTask !== null}
              className={`flex min-h-8 items-center gap-1 rounded-l-full px-2.5 py-1.5 text-[12px] font-semibold text-white shadow-sm transition active:scale-95 sm:gap-1.5 sm:px-3.5 ${
                exportTask === 'video'
                  ? 'bg-[#FF3B30] shadow-[#FF3B30]/30'
                  : 'bg-[#007AFF] shadow-[#007AFF]/25 hover:bg-[#0071E3]'
              }`}
            >
              {exportTask ? (
                <>
                  <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                  <span>{exportTask === 'video' ? '360°…' : 'Saving…'}</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden min-[375px]:inline">Export</span>
                </>
              )}
            </button>

            <button type="button" aria-label="Export formats" aria-expanded={exportMenuOpen}
              disabled={exportTask !== null} onClick={() => setExportMenuOpen((open) => !open)}
              className="flex w-7 items-center justify-center rounded-r-full border-l border-white/30 text-white hover:bg-white/15">
              <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-56 origin-top-right overflow-hidden rounded-2xl border border-black/[0.08] bg-white/95 p-1.5 shadow-xl backdrop-blur-2xl">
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
                    <div className="text-[10px] text-[#86868B]">360° video of the current pose</div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Compact PiP Camera Feed when Live */}
      <div
        className={`studio-camera-feed absolute left-4 z-10 overflow-hidden rounded-2xl border border-white/60 bg-black shadow-xl transition-all duration-300 ${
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

      {tracker.status !== 'idle' && (
        <div className={`pointer-events-none absolute inset-x-0 z-30 flex justify-center px-3 ${igPreview ? 'top-24' : 'top-14'}`}>
          {tracker.error ? (
            <div role="alert" className="pointer-events-auto flex max-w-sm flex-wrap items-center justify-center gap-2 rounded-xl bg-[#842621] px-3 py-2 text-center text-xs text-white shadow-lg">
              <span>{tracker.error}</span>
              <button onClick={tracker.start} className="rounded-full bg-white/20 px-2 py-1 font-semibold">Try again</button>
              <button onClick={tracker.stop} aria-label="Dismiss camera error" className="rounded-full p-1"><X className="h-3.5 w-3.5" /></button>
            </div>
          ) : (
            <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-[#1D1D1F]/90 px-3 py-1.5 text-xs font-medium text-white">
              <span role="status">
                {tracker.isLoading ? 'Starting camera…' : tracker.status === 'waiting' ? 'Waiting for a face' : 'Tracking face'}
              </span>
              {tracker.isActive && (
                <button
                  onClick={() => {
                    tracker.recenter()
                    handleSelectCameraView('front')
                  }}
                  className="flex items-center gap-1 rounded-full bg-white/15 px-2 py-1"
                >
                  <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                  Recenter
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Slim Floating 14-Expression Strip gliding smoothly above the overlay dock */}
      <div
        role="group"
        aria-label="Expressions"
        className="studio-expressions pointer-events-none absolute inset-x-0 z-20 flex flex-col items-center gap-1.5 px-4 transition-[bottom] duration-200 ease-out"
      >
        {!igPreview && (
          <div aria-live="polite" className="rounded-full bg-[#1D1D1F]/88 px-2.5 py-0.5 text-[11px] font-semibold tracking-tight text-white shadow-md backdrop-blur-xl">
            {hoveredPresetLabel ?? (tracker.isActive ? 'Live expression' : preset?.label ?? 'Custom expression')}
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
                aria-label={preset.label}
                aria-pressed={active}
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
                <span aria-hidden="true" className="leading-none">{preset.emoji}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div role="status" className="pointer-events-none absolute inset-x-3 top-28 z-40 mx-auto w-fit rounded-xl bg-[#1D1D1F] px-4 py-2 text-center text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}

      <CustomizerPanel
        config={config}
        activeVibeId={activeVibeId}
        thumbnails={wardrobeThumbnails}
        onChangeConfig={handleChangeConfig}
        manualShapes={manualShapes}
        onChangeManualShape={handleChangeManualShape}
        isLive={tracker.isActive}
        onApplyVibe={handleApplyVibe}
        onReset={handleResetConfig}
        savedLookNames={namedLooks.map(({ name }) => name)}
        onSaveLook={handleSaveLook}
        onLoadLook={handleLoadLook}
        activeCategory={activeCategory}
        onChangeCategory={setActiveCategory}
        selectedTattooId={selectedTattooId}
        onSelectTattoo={setSelectedTattooId}
        onAddTattoo={handleAddTattoo}
        onUpdateTattoo={handleUpdateTattoo}
        onRemoveTattoo={handleRemoveTattoo}
        onClearTattoos={handleClearTattoos}
        onUndoTattoo={handleUndoTattoo}
        canUndoTattoo={tattooHistory.length > 0}
        speechRef={speechRef}
        onRingBell={bell.ready ? handleRingBell : undefined}
        bellError={bell.error}
        onPuff={handleBlowBubble}
        onSpeechAudition={() => {
          bell.stop()
          if (tracker.isActive || tracker.isLoading) tracker.stop()
        }}
        drawerRef={drawerRef}
      />
    </div>
  )
}
