import { MAKEUP } from '../styleCatalog'
import { RefObject, useState } from 'react'
import {
  Ban,
  Check,
  ChevronDown,
  ChevronUp,
  FlipHorizontal2,
  Hand,
  Pipette,
  RotateCcw,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import {
  ACCENT_SWATCHES,
  BG_SWATCHES,
  MAKEUP_SWATCHES,
  STYLE_VIBES,
  TATTOO_SWATCHES,
  UNIVERSAL_TATTOO_META,
} from '../presets'
import {
  BlendshapeMap,
  HardwareFinish,
  MemojiConfig,
  StyleVibe,
  TattooStamp,
  UniversalTattooKind,
} from '../types'
import { EDITION_JEWELRY, EYEWEAR, FACE_DETAILS, HEADWEAR, JEWELRY } from '../wardrobeCatalog'
import { SavedLooks } from './SavedLooks'
import { SpeechPanel } from './SpeechPanel'
import type { SpeechDrive } from '../speech/visemes'

export type CategoryId =
  | 'vibes'
  | 'makeup'
  | 'tattoos'
  | 'eyewear'
  | 'headwear'
  | 'jewelry'
  | 'face'
  | 'speech'

interface CustomizerPanelProps {
  config: MemojiConfig
  activeVibeId: string | null
  thumbnails: Record<string, string>
  onChangeConfig: (patch: Partial<MemojiConfig>) => void
  manualShapes: BlendshapeMap
  onChangeManualShape: (key: string, value: number) => void
  isLive: boolean
  onApplyVibe: (vibe: StyleVibe) => void
  onReset: () => void
  savedLookNames: string[]
  onSaveLook: (name: string) => string | null
  onLoadLook: (name: string) => void
  activeCategory: CategoryId
  onChangeCategory: (cat: CategoryId) => void
  selectedTattooId: string | null
  onSelectTattoo: (id: string | null) => void
  onAddTattoo: (kind: UniversalTattooKind) => void
  onUpdateTattoo: (id: string, patch: Partial<TattooStamp>) => void
  onRemoveTattoo: (id: string) => void
  onClearTattoos: () => void
  onUndoTattoo: () => void
  canUndoTattoo: boolean
  speechRef: React.MutableRefObject<SpeechDrive | null>
  onSpeechAudition: () => void
  drawerRef?: RefObject<HTMLElement>
}

const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'vibes', label: 'Outfits' },
  { id: 'headwear', label: 'Headwear' },
  { id: 'eyewear', label: 'Eyewear' },
  { id: 'jewelry', label: 'Jewelry' },
  { id: 'makeup', label: 'Makeup' },
  { id: 'tattoos', label: 'Tattoos' },
  { id: 'face', label: 'Face' },
  { id: 'speech', label: 'Speech' },
]

function SwatchRow({
  swatches,
  selected,
  onSelect,
  allowCustom = false,
  compact = false,
}: {
  swatches: { name: string; color: string }[]
  selected: string
  onSelect: (color: string) => void
  allowCustom?: boolean
  compact?: boolean
}) {
  return (
    <div role={compact ? 'group' : undefined} aria-label={compact ? 'Background colors' : undefined}
      className={`studio-swatches flex items-center px-0.5 py-1 ${compact ? 'flex-wrap gap-1' : 'no-scrollbar gap-2 overflow-x-auto'}`}>
      {allowCustom && (
        <label
          title="Pick any color"
          className={`relative flex shrink-0 cursor-pointer items-center justify-center rounded-full shadow-sm ring-1 ring-black/15 transition-transform hover:scale-105 ${compact ? 'h-4 w-4' : 'h-7 w-7'}`}
          style={{
            background:
              'conic-gradient(#ff3b30, #ff9500, #ffcc00, #34c759, #00c7be, #007aff, #af52de, #ff2d55, #ff3b30)',
          }}
        >
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/90 shadow-xs">
            <Pipette className="h-2.5 w-2.5 text-[#1D1D1F]" />
          </span>
          <input
            type="color"
            value={selected}
            onChange={(e) => onSelect(e.target.value)}
            className="sr-only"
          />
        </label>
      )}
      {swatches.map((s) => {
        const isSelected = selected.toLowerCase() === s.color.toLowerCase()
        return (
          <button
            key={s.name}
            title={s.name}
            aria-pressed={isSelected}
            onClick={() => onSelect(s.color)}
            className={`relative ${compact ? 'h-4 w-4' : 'h-7 w-7'} shrink-0 rounded-full transition-transform ${
              isSelected
                ? 'scale-105 ring-2 ring-[#007AFF] ring-offset-2 ring-offset-white'
                : 'ring-1 ring-black/10 hover:scale-105'
            }`}
            style={{ backgroundColor: s.color }}
          />
        )
      })}
    </div>
  )
}

function WardrobeTile({ label, icon, active, thumbnail, onClick }: {
  label: string
  icon?: string
  active?: boolean
  thumbnail?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className="studio-tile relative flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-2.5 text-center text-[11px] font-semibold leading-tight outline-offset-2 focus-visible:outline-[#007AFF]"
    >
      <span aria-hidden="true" className="flex h-14 w-full items-center justify-center text-[29px]">
        {thumbnail ? <img className="h-full w-full object-contain" src={thumbnail} alt="" draggable={false} /> : icon || <Ban className="h-5 w-5 text-[#86868B]" />}
      </span>
      <span>{label}</span>
      {active && <Check aria-hidden="true" className="absolute right-1.5 top-1.5 h-3.5 w-3.5 text-[#007AFF]" />}
    </button>
  )
}

const catalogGrid = 'grid grid-cols-3 gap-2 min-[520px]:grid-cols-4 min-[900px]:grid-cols-3 min-[1450px]:grid-cols-4'

function PillOption({
  label,
  icon,
  active,
  onClick,
}: {
  label: string
  icon?: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition ${
        active
          ? 'bg-[#007AFF]/12 text-[#007AFF] ring-1.5 ring-[#007AFF]'
          : 'bg-[#F2F2F7] text-[#3A3A3C] hover:bg-[#E5E5EA]'
      }`}
    >
      {icon && <span aria-hidden="true" className="text-[13px] leading-none">{icon}</span>}
      <span>{label}</span>
    </button>
  )
}

const HARDWARE_FINISHES: { id: HardwareFinish; label: string }[] = [
  { id: 'gold', label: 'Gold' },
  { id: 'silver', label: 'Silver' },
  { id: 'gunmetal', label: 'Gunmetal' },
]

function HardwareOptions({ finish, onSelect }: {
  finish: HardwareFinish
  onSelect: (finish: HardwareFinish) => void
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="mr-1 text-[11px] font-semibold text-[#52525B]">Metal finish</span>
      {HARDWARE_FINISHES.map(({ id, label }) => (
        <PillOption key={id} label={label} active={finish === id} onClick={() => onSelect(id)} />
      ))}
    </div>
  )
}

export function CustomizerPanel({
  config,
  activeVibeId,
  thumbnails,
  onChangeConfig,
  manualShapes,
  onChangeManualShape,
  isLive,
  onApplyVibe,
  onReset,
  savedLookNames,
  onSaveLook,
  onLoadLook,
  activeCategory,
  onChangeCategory,
  selectedTattooId,
  onSelectTattoo,
  onAddTattoo,
  onUpdateTattoo,
  onRemoveTattoo,
  onClearTattoos,
  onUndoTattoo,
  canUndoTattoo,
  speechRef,
  onSpeechAudition,
  drawerRef,
}: CustomizerPanelProps) {
  const [collapsed, setCollapsed] = useState(false)
  const hasEarringFinish = config.earrings === 'earCuffs' || EDITION_JEWELRY.some(({ id }) => config.earrings === id)

  const selectedStamp =
    config.tattoos.find((t) => t.id === selectedTattooId) ??
    config.tattoos[config.tattoos.length - 1] ??
    null

  return (
    <section
      ref={drawerRef}
      aria-label="Wardrobe"
      data-collapsed={collapsed ? '' : undefined}
      data-tattoo-tool={activeCategory === 'tattoos' ? '' : undefined}
      className="studio-wardrobe pointer-events-auto absolute inset-x-0 bottom-0 z-20 flex min-h-0 flex-col rounded-t-[24px] border border-black/[0.06] bg-white/95 shadow-[0_-6px_28px_rgba(0,0,0,0.06)] backdrop-blur-2xl"
    >
      <div className="studio-wardrobe-header grid shrink-0 grid-cols-[1fr_auto_auto] items-center gap-1 border-b border-black/[0.06] px-3 py-2">
        <h1 className="text-base font-semibold tracking-tight text-[#1D1D1F]">Wardrobe</h1>
        <button type="button" aria-label="Reset" title="Reset look" onClick={onReset}
          className="col-start-2 row-start-1 flex h-8 w-8 items-center justify-center justify-self-end rounded-full bg-[#F2F2F7] text-[#52525B] hover:bg-[#E5E5EA]">
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
        </button>

        <nav aria-label="Wardrobe categories" className="studio-categories no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto sm:max-w-full">
          {CATEGORIES.map((cat, index) => {
            const active = activeCategory === cat.id && !collapsed
            return (
              <button
                key={cat.id}
                aria-pressed={active}
                onClick={() => {
                  onChangeCategory(cat.id)
                  setCollapsed(false)
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                  event.preventDefault()
                  const direction = event.key === 'ArrowRight' ? 1 : -1
                  const next = (index + direction + CATEGORIES.length) % CATEGORIES.length
                  event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus()
                  onChangeCategory(CATEGORIES[next].id)
                  setCollapsed(false)
                }}
                className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold transition-all ${
                  active
                    ? 'bg-[#1D1D1F] text-white'
                    : 'text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F]'
                }`}
              >
                {cat.label}
              </button>
            )
          })}
        </nav>

        <button
          onClick={() => setCollapsed((c) => !c)}
          title={collapsed ? 'Show wardrobe' : 'Hide wardrobe'}
          aria-label={collapsed ? 'Show wardrobe' : 'Hide wardrobe'}
          aria-expanded={!collapsed}
          className="col-start-3 row-start-1 flex h-8 w-8 items-center justify-center justify-self-end rounded-full text-[#86868B] transition hover:bg-black/[0.06] hover:text-[#1D1D1F]"
        >
          {collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      <div key={activeCategory} className="studio-wardrobe-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-5" data-collapsed={collapsed ? '' : undefined}>
        <div className="mx-auto max-w-4xl">
            {activeCategory === 'vibes' && (
              <div className={catalogGrid}>
                {STYLE_VIBES.map((vibe) => (
                  <WardrobeTile key={vibe.id} label={vibe.label} icon={vibe.emoji} active={activeVibeId === vibe.id}
                    onClick={() => onApplyVibe(vibe)} />
                ))}
              </div>
            )}

            {activeCategory === 'makeup' && (
              <div className="space-y-3">
                <div className={catalogGrid}>
                  {MAKEUP.map((item) => (
                    <WardrobeTile key={item.id} label={item.label} icon={item.icon}
                      active={config.makeup === item.id} onClick={() => onChangeConfig({ makeup: item.id })} />
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                      Tint
                    </span>
                    <SwatchRow
                      swatches={MAKEUP_SWATCHES}
                      selected={config.makeupColor}
                      onSelect={(makeupColor) => onChangeConfig({ makeupColor })}
                      allowCustom
                    />
                  </div>
                  <div className="flex w-44 shrink-0 items-center gap-2">
                    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                      Lip Gloss
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={config.lipGloss}
                      onChange={(e) => onChangeConfig({ lipGloss: parseFloat(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                </div>
              </div>
            )}

            {activeCategory === 'tattoos' && (
              <div className="space-y-2">
                {/* Row 1: Universal Draggable Tattoo Stamps */}
                <div className="grid grid-cols-3 gap-1.5 min-[1200px]:grid-cols-4">
                  {UNIVERSAL_TATTOO_META.map((item) => {
                    const isSelectedKind = selectedStamp?.kind === item.kind
                    return (
                      <button
                        key={item.kind}
                        onClick={() => onAddTattoo(item.kind)}
                        title={`Add ${item.label} tattoo`}
                        className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium transition active:scale-95 ${
                          isSelectedKind
                            ? 'bg-[#007AFF]/12 text-[#007AFF] ring-1.5 ring-[#007AFF]'
                            : 'bg-[#F2F2F7] text-[#3A3A3C] hover:bg-[#E5E5EA]'
                        }`}
                      >
                        <span className="text-[13px] leading-none">{item.icon}</span>
                        <span>{item.label}</span>
                      </button>
                    )
                  })}

                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={onUndoTattoo}
                    disabled={!canUndoTattoo}
                    title="Undo tattoo edit"
                    className="flex min-h-7 shrink-0 items-center gap-1 rounded-full bg-[#F2F2F7] px-2.5 text-[11px] font-semibold text-[#1D1D1F] disabled:opacity-40"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>Undo</span>
                  </button>
                  {config.tattoos.length > 0 && (
                    <button
                      onClick={onClearTattoos}
                      title="Remove all tattoos"
                      className="flex min-h-7 shrink-0 items-center gap-1 rounded-full bg-[#FF3B30]/10 px-2.5 text-[11px] font-semibold text-[#FF3B30] transition hover:bg-[#FF3B30]/18"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>

                {/* Row 2: Active Stamp Placement Controls + Layer Pills (or Drag Hint when empty) */}
                {selectedStamp ? (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                      {/* Ink swatches for selected stamp */}
                      <div className="flex items-center gap-2">
                        <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                          Ink
                        </span>
                        <SwatchRow
                          swatches={TATTOO_SWATCHES}
                          selected={selectedStamp.color}
                          onSelect={(color) => {
                            onUpdateTattoo(selectedStamp.id, { color })
                            onChangeConfig({ tattooColor: color })
                          }}
                          allowCustom
                        />
                      </div>

                      {/* Size slider */}
                      <div className="flex w-28 shrink-0 items-center gap-1.5">
                        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-[#86868B]">
                          Size
                        </span>
                        <input
                          type="range"
                          aria-label="Tattoo size"
                          min={0.4}
                          max={1.8}
                          step={0.05}
                          value={selectedStamp.size}
                          onChange={(e) =>
                            onUpdateTattoo(selectedStamp.id, { size: parseFloat(e.target.value) })
                          }
                          className="w-full"
                        />
                      </div>

                      {/* Rotation slider */}
                      <div className="flex w-28 shrink-0 items-center gap-1.5">
                        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-[#86868B]">
                          Tilt
                        </span>
                        <input
                          type="range"
                          aria-label="Tattoo tilt"
                          min={-180}
                          max={180}
                          step={5}
                          value={selectedStamp.rotation}
                          onChange={(e) =>
                            onUpdateTattoo(selectedStamp.id, {
                              rotation: parseFloat(e.target.value),
                            })
                          }
                          className="w-full"
                        />
                      </div>

                      {/* Mirror L/R toggle */}
                      <button
                        onClick={() =>
                          onUpdateTattoo(selectedStamp.id, { mirrored: !selectedStamp.mirrored })
                        }
                        title="Mirror tattoo symmetrically on left & right"
                        className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                          selectedStamp.mirrored
                            ? 'bg-[#007AFF]/12 text-[#007AFF] ring-1.5 ring-[#007AFF]'
                            : 'bg-[#F2F2F7] text-[#6E6E73] hover:bg-[#E5E5EA]'
                        }`}
                      >
                        <FlipHorizontal2 className="h-3 w-3" />
                        <span>Mirror</span>
                      </button>

                      {/* Active placed stamp chips (when multiple stamps exist, switch or delete cleanly) */}
                      <div className="ml-auto flex items-center gap-1">
                        {config.tattoos.map((st) => {
                          const meta = UNIVERSAL_TATTOO_META.find((m) => m.kind === st.kind)
                          const isSel = st.id === selectedStamp.id
                          return (
                            <div
                              key={st.id}
                              className={`flex items-center gap-1 rounded-full py-0.5 pl-2 pr-1 text-[11px] font-medium transition ${
                                isSel
                                  ? 'bg-[#1D1D1F] text-white'
                                  : 'bg-[#F2F2F7] text-[#3A3A3C] hover:bg-[#E5E5EA]'
                              }`}
                            >
                              <button onClick={() => onSelectTattoo(st.id)} className="leading-none">
                                {meta?.icon ?? '✦'}
                              </button>
                              <button
                                onClick={() => onRemoveTattoo(st.id)}
                                title="Remove stamp"
                                className="rounded-full p-0.5 opacity-70 hover:opacity-100"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#007AFF]">
                      <Hand className="h-3 w-3" />
                      <span>Drag on the skin to place. Drag the background to rotate.</span>
                    </div>
                  </div>
                ) : (
                  <p className="py-1 text-center text-[11px] text-[#86868B]">
                    Tap any universal tattoo above to place it, then drag it right across the 3D face.
                  </p>
                )}
              </div>
            )}

            {activeCategory === 'eyewear' && (
              <div className="space-y-2">
                <div className={catalogGrid}>
                  {EYEWEAR.map((item) => (
                    <WardrobeTile
                      key={item.id}
                      label={item.label}
                      icon={'icon' in item ? item.icon : undefined}
                      thumbnail={thumbnails[`eyewear-${item.id}`]}
                      active={config.eyewear === item.id}
                      onClick={() => {
                        if (config.eyewear !== item.id) onChangeConfig({ eyewear: item.id, ...('color' in item ? { eyewearColor: item.color } : {}) })
                      }}
                    />
                  ))}
                </div>
                <fieldset className="space-y-2 border-t border-black/[0.06] pt-3">
                  <legend className="px-1 text-[11px] font-semibold text-[#52525B]">Face details</legend>
                  <div className={catalogGrid}>
                    {FACE_DETAILS.map((item) => (
                      <WardrobeTile key={item.id} label={item.label} icon={item.icon}
                        thumbnail={thumbnails[`detail-${item.id}`]} active={config[item.id]}
                        onClick={() => onChangeConfig({ [item.id]: !config[item.id] })} />
                    ))}
                  </div>
                  {config.nosePatch && (
                    <input
                      type="color"
                      aria-label="Band-Aid color"
                      value={config.nosePatchColor}
                      onChange={(event) => onChangeConfig({ nosePatchColor: event.target.value })}
                      className="h-7 w-7 shrink-0 cursor-pointer rounded-full"
                    />
                  )}
                </fieldset>
                {config.browBar && (
                  <HardwareOptions finish={config.hardwareFinish} onSelect={(hardwareFinish) => onChangeConfig({ hardwareFinish })} />
                )}
                {config.eyewear !== 'none' && (
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                      Color
                    </span>
                    <SwatchRow
                      swatches={ACCENT_SWATCHES}
                      selected={config.eyewearColor}
                      onSelect={(eyewearColor) => onChangeConfig({ eyewearColor })}
                      allowCustom
                    />
                  </div>
                )}
              </div>
            )}

            {activeCategory === 'headwear' && (
              <div className="space-y-2">
                <div className={catalogGrid}>
                  {HEADWEAR.map((item) => (
                    <WardrobeTile
                      key={item.id}
                      label={item.label}
                      icon={'icon' in item ? item.icon : undefined}
                      thumbnail={thumbnails[`headwear-${item.id}`]}
                      active={config.headwear === item.id}
                      onClick={() => {
                        if (config.headwear !== item.id) onChangeConfig({ headwear: item.id, ...('color' in item ? { headwearColor: item.color } : {}) })
                      }}
                    />
                  ))}
                </div>
                {config.headwear !== 'none' && (
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                      Color
                    </span>
                    <SwatchRow
                      swatches={ACCENT_SWATCHES}
                      selected={config.headwearColor}
                      onSelect={(headwearColor) => onChangeConfig({ headwearColor })}
                      allowCustom
                    />
                  </div>
                )}
                {config.headwear === 'beanie' && (
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-[#52525B]">
                    <label htmlFor="knit-binding-color">Knit binding</label>
                    <input id="knit-binding-color" type="color" value={config.beanieTrimColor ?? config.headwearColor}
                      className="h-7 w-7 cursor-pointer rounded-full"
                      onChange={(event) => onChangeConfig({ beanieTrimColor: event.target.value })} />
                    {config.beanieTrimColor && (
                      <button onClick={() => onChangeConfig({ beanieTrimColor: null })}
                        className="rounded-full bg-[#F2F2F7] px-2 py-1">Match knit</button>
                    )}
                  </div>
                )}
              </div>
            )}

            {activeCategory === 'jewelry' && (
              <div className="space-y-1.5">
                <div className={catalogGrid}>
                  {JEWELRY.map((item) => (
                    <WardrobeTile
                      key={item.id}
                      label={item.label}
                      icon={'icon' in item ? item.icon : undefined}
                      thumbnail={thumbnails[`jewelry-${item.id}`]}
                      active={config.earrings === item.id}
                      onClick={() => onChangeConfig({ earrings: item.id })}
                    />
                  ))}
                </div>
                {hasEarringFinish && (
                  <HardwareOptions finish={config.hardwareFinish} onSelect={(hardwareFinish) => onChangeConfig({ hardwareFinish })} />
                )}
                {config.headwear === 'headphones' && config.earrings !== 'none' && config.earrings !== 'crestRings' && (
                  <p className="text-[11px] text-[#52525B]">This jewelry sits under Studio Cans.</p>
                )}
              </div>
            )}

            {activeCategory === 'face' && (
              <div
                className={`grid grid-cols-2 gap-x-5 gap-y-1.5 sm:grid-cols-4 min-[900px]:grid-cols-2 ${
                  isLive ? 'pointer-events-none opacity-45' : ''
                }`}
              >
                {[
                  { label: 'Smile', keys: ['mouthSmileLeft', 'mouthSmileRight'] },
                  { label: 'Jaw Open', keys: ['jawOpen'] },
                  { label: 'Tongue', keys: ['tongueOut'] },
                  { label: 'Happy ^ ^', keys: ['eyeHappyLeft', 'eyeHappyRight'] },
                  { label: 'Sleepy ︶', keys: ['eyeSleepyLeft', 'eyeSleepyRight'] },
                  { label: 'Pucker', keys: ['mouthPucker'] },
                  { label: 'Puff', keys: ['cheekPuff'] },
                  { label: 'Fierce', keys: ['browDownLeft', 'browDownRight'] },
                  { label: 'Brow Lift', keys: ['browInnerUp'] },
                  { label: 'Left Brow', keys: ['browOuterUpLeft'] },
                  { label: 'Right Brow', keys: ['browOuterUpRight'] },
                  { label: 'Left Wink', keys: ['eyeBlinkLeft'] },
                  { label: 'Right Wink', keys: ['eyeBlinkRight'] },
                  { label: 'Wide Eyes', keys: ['eyeWideLeft', 'eyeWideRight'] },
                  { label: 'Squint', keys: ['eyeSquintLeft', 'eyeSquintRight'] },
                  { label: 'Nose Sneer', keys: ['noseSneerLeft', 'noseSneerRight'] },
                  { label: 'Lip Round', keys: ['mouthFunnel'] },
                  { label: 'Frown', keys: ['mouthFrownLeft', 'mouthFrownRight'] },
                ].map((ctrl) => {
                  const val = manualShapes[ctrl.keys[0]] ?? 0
                  return (
                    <div key={ctrl.label} className="space-y-0.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium text-[#1D1D1F]">{ctrl.label}</span>
                        <span className="tabular-nums text-[#86868B]">
                          {Math.round(val * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={ctrl.label}
                        disabled={isLive}
                        min={0}
                        max={1}
                        step={0.01}
                        value={val}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value)
                          ctrl.keys.forEach((k) => onChangeManualShape(k, v))
                        }}
                        className="w-full"
                      />
                    </div>
                  )
                })}
              </div>
            )}

            {activeCategory === 'speech' && <SpeechPanel driveRef={speechRef} onAudition={onSpeechAudition} />}

          </div>
        </div>
      <footer className="studio-wardrobe-footer shrink-0 border-t border-black/[0.06] px-3 py-2.5 sm:px-5" data-collapsed={collapsed ? '' : undefined}>
        <div className="flex items-center gap-2 pb-2">
          <span className="shrink-0 text-[11px] font-semibold text-[#52525B]">Background</span>
          <SwatchRow swatches={BG_SWATCHES} selected={config.bgColor}
            onSelect={(bgColor) => onChangeConfig({ bgColor })} allowCustom compact />
        </div>
        <SavedLooks names={savedLookNames} onSave={onSaveLook} onLoad={onLoadLook} />
      </footer>
    </section>
  )
}
