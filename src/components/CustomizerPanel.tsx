import { RefObject, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Dices,
  FlipHorizontal2,
  Hand,
  Pipette,
  Sparkles,
  Trash2,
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
  EarringType,
  EyewearType,
  HeadwearType,
  LightingPreset,
  MakeupStyle,
  MemojiConfig,
  StyleVibe,
  TattooStamp,
  UniversalTattooKind,
} from '../types'

export type CategoryId =
  | 'vibes'
  | 'makeup'
  | 'tattoos'
  | 'eyewear'
  | 'headwear'
  | 'jewelry'
  | 'face'
  | 'studio'

interface CustomizerPanelProps {
  config: MemojiConfig
  onChangeConfig: (patch: Partial<MemojiConfig>) => void
  manualShapes: BlendshapeMap
  onChangeManualShape: (key: string, value: number) => void
  isLive: boolean
  onApplyVibe: (vibe: StyleVibe) => void
  onRandomize: () => void
  activeCategory: CategoryId
  onChangeCategory: (cat: CategoryId) => void
  selectedTattooId: string | null
  onSelectTattoo: (id: string | null) => void
  onAddTattoo: (kind: UniversalTattooKind) => void
  onUpdateTattoo: (id: string, patch: Partial<TattooStamp>) => void
  onRemoveTattoo: (id: string) => void
  onClearTattoos: () => void
  igPreview: boolean
  onToggleIgPreview: () => void
  drawerRef?: RefObject<HTMLElement>
}

const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'vibes', label: 'Vibes' },
  { id: 'makeup', label: 'Makeup' },
  { id: 'tattoos', label: 'Tattoos' },
  { id: 'eyewear', label: 'Eyewear' },
  { id: 'headwear', label: 'Headwear' },
  { id: 'jewelry', label: 'Jewelry' },
  { id: 'face', label: 'Face' },
  { id: 'studio', label: 'Studio' },
]

function SwatchRow({
  swatches,
  selected,
  onSelect,
  allowCustom = false,
}: {
  swatches: { name: string; color: string }[]
  selected: string
  onSelect: (color: string) => void
  allowCustom?: boolean
}) {
  return (
    <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-0.5 py-1">
      {allowCustom && (
        <label
          title="Pick any color"
          className="relative flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full shadow-sm ring-1 ring-black/15 transition-transform hover:scale-105"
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
            onClick={() => onSelect(s.color)}
            className={`relative h-7 w-7 shrink-0 rounded-full transition-transform ${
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
      className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition ${
        active
          ? 'bg-[#007AFF]/12 text-[#007AFF] ring-1.5 ring-[#007AFF]'
          : 'bg-[#F2F2F7] text-[#3A3A3C] hover:bg-[#E5E5EA]'
      }`}
    >
      {icon && <span className="text-[13px] leading-none">{icon}</span>}
      <span>{label}</span>
    </button>
  )
}

export function CustomizerPanel({
  config,
  onChangeConfig,
  manualShapes,
  onChangeManualShape,
  isLive,
  onApplyVibe,
  onRandomize,
  activeCategory,
  onChangeCategory,
  selectedTattooId,
  onSelectTattoo,
  onAddTattoo,
  onUpdateTattoo,
  onRemoveTattoo,
  onClearTattoos,
  igPreview,
  onToggleIgPreview,
  drawerRef,
}: CustomizerPanelProps) {
  const [collapsed, setCollapsed] = useState(false)

  const selectedStamp =
    config.tattoos.find((t) => t.id === selectedTattooId) ??
    config.tattoos[config.tattoos.length - 1] ??
    null

  return (
    <section
      ref={drawerRef}
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-20 rounded-t-[24px] border-t border-black/[0.06] bg-white/92 shadow-[0_-6px_28px_rgba(0,0,0,0.06)] backdrop-blur-2xl"
    >
      {/* Slim Apple Category Tab Bar + IG Story Circle Preview Button + Collapse Toggle */}
      <div className="relative flex items-center justify-center border-b border-black/[0.05] px-24 py-2">
        {/* Left: 1-Click Instagram Circle Profile Picture Preview Toggle */}
        <button
          onClick={onToggleIgPreview}
          title="Preview circular Instagram profile picture crop with animated Story ring"
          className={`absolute left-3 flex items-center gap-1.5 rounded-full py-1 pl-1.5 pr-2.5 text-[11px] font-semibold transition active:scale-95 ${
            igPreview
              ? 'bg-[#1D1D1F] text-white shadow-sm'
              : 'bg-[#F2F2F7] text-[#1D1D1F] hover:bg-[#E5E5EA]'
          }`}
        >
          <span className="relative flex h-4 w-4 items-center justify-center rounded-full p-[1.5px]">
            <span className="ig-story-gradient-spin absolute inset-0 rounded-full" />
            <span
              className={`relative h-full w-full rounded-full ${
                igPreview ? 'bg-[#1D1D1F]' : 'bg-white'
              }`}
            />
          </span>
          <span className="hidden sm:inline">IG PFP</span>
        </button>

        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id && !collapsed
            return (
              <button
                key={cat.id}
                onClick={() => {
                  if (activeCategory === cat.id && collapsed) {
                    setCollapsed(false)
                  } else {
                    onChangeCategory(cat.id)
                    setCollapsed(false)
                  }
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
        </div>

        <button
          onClick={() => setCollapsed((c) => !c)}
          title={collapsed ? 'Expand studio tray' : 'Hide tray for full view'}
          className="absolute right-3 flex h-7 w-7 items-center justify-center rounded-full text-[#86868B] transition hover:bg-black/[0.06] hover:text-[#1D1D1F]"
        >
          {collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {/* Compact Content-Hugging Controls (overlay drawer: zero canvas resize or jump!) */}
      {!collapsed && (
        <div className="max-h-[168px] overflow-y-auto px-5 py-2.5">
          <div className="mx-auto max-w-4xl">
            {activeCategory === 'vibes' && (
              <div className="space-y-2">
                <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-0.5 py-1">
                  {STYLE_VIBES.map((vibe) => (
                    <button
                      key={vibe.id}
                      onClick={() => onApplyVibe(vibe)}
                      className="flex shrink-0 items-center gap-1.5 rounded-2xl bg-[#F2F2F7] px-3.5 py-2 text-[12px] font-semibold text-[#1D1D1F] transition hover:bg-[#E5E5EA] active:scale-95"
                    >
                      <span className="text-base leading-none">{vibe.emoji}</span>
                      <span>{vibe.label}</span>
                    </button>
                  ))}

                  <button
                    onClick={onRandomize}
                    className="flex shrink-0 items-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#007AFF] to-[#AF52DE] px-3.5 py-2 text-[12px] font-semibold text-white shadow-sm transition hover:opacity-95 active:scale-95"
                  >
                    <Dices className="h-3.5 w-3.5" />
                    <span>Surprise Me</span>
                  </button>
                </div>

                <p className="text-center text-[11px] text-[#86868B]">
                  Tap a curated vibe to jump right in, or mix Makeup, draggable Tattoos, Eyewear, Headwear & Jewelry.
                </p>
              </div>
            )}

            {activeCategory === 'makeup' && (
              <div className="space-y-2">
                <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-0.5 py-1">
                  {(
                    [
                      { id: 'none', label: 'Natural', icon: '✨' },
                      { id: 'editorialWing', label: 'Editorial Wing', icon: '🪽' },
                      { id: 'softGlam', label: 'Soft Glam', icon: '🌸' },
                      { id: 'dollBlush', label: 'Doll Blush', icon: '🎀' },
                      { id: 'glossyGoth', label: 'Glossy Goth', icon: '🖤' },
                      { id: 'cyberChrome', label: 'Cyber Chrome', icon: '💿' },
                    ] as { id: MakeupStyle; label: string; icon: string }[]
                  ).map((item) => (
                    <PillOption
                      key={item.id}
                      label={item.label}
                      icon={item.icon}
                      active={config.makeup === item.id}
                      onClick={() => onChangeConfig({ makeup: item.id })}
                    />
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
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-0.5 py-0.5">
                  {UNIVERSAL_TATTOO_META.map((item) => {
                    const isSelectedKind = selectedStamp?.kind === item.kind
                    return (
                      <button
                        key={item.kind}
                        onClick={() => onAddTattoo(item.kind)}
                        title={`Add ${item.label} tattoo — then drag on the 3D face to place!`}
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

                  {config.tattoos.length > 0 && (
                    <button
                      onClick={onClearTattoos}
                      title="Remove all tattoos"
                      className="ml-auto flex shrink-0 items-center gap-1 rounded-full bg-[#FF3B30]/10 px-2.5 py-1 text-[11px] font-semibold text-[#FF3B30] transition hover:bg-[#FF3B30]/18"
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
                      <span>Drag directly on the 3D face to glide & place anywhere on the skin</span>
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
                <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-0.5 py-1">
                  {(
                    [
                      { id: 'none', label: 'None' },
                      { id: 'round', label: 'Apple Round', icon: '👓' },
                      { id: 'shades', label: 'Tortoise Shades', icon: '🕶️' },
                      { id: 'starShades', label: 'Star Shades', icon: '🌟' },
                      { id: 'visor', label: 'Cyber Visor', icon: '🥽' },
                      { id: 'nosePatch', label: 'Band-Aid', icon: '🩹' },
                      { id: 'faceGems', label: 'Face Gems', icon: '💎' },
                    ] as { id: EyewearType; label: string; icon?: string }[]
                  ).map((item) => (
                    <PillOption
                      key={item.id}
                      label={item.label}
                      icon={item.icon}
                      active={config.eyewear === item.id}
                      onClick={() => onChangeConfig({ eyewear: item.id })}
                    />
                  ))}
                </div>
                {config.eyewear !== 'none' && config.eyewear !== 'faceGems' && (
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
                <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-0.5 py-1">
                  {(
                    [
                      { id: 'none', label: 'None' },
                      { id: 'crown', label: 'Royal Crown', icon: '👑' },
                      { id: 'headphones', label: 'Studio Cans', icon: '🎧' },
                      { id: 'beanie', label: 'Knit Beanie', icon: '🧶' },
                      { id: 'bucketHat', label: 'Bucket Hat', icon: '🧢' },
                      { id: 'halo', label: 'Halo', icon: '😇' },
                    ] as { id: HeadwearType; label: string; icon?: string }[]
                  ).map((item) => (
                    <PillOption
                      key={item.id}
                      label={item.label}
                      icon={item.icon}
                      active={config.headwear === item.id}
                      onClick={() => onChangeConfig({ headwear: item.id })}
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
              </div>
            )}

            {activeCategory === 'jewelry' && (
              <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-0.5 py-1.5">
                {(
                  [
                    { id: 'none', label: 'None' },
                    { id: 'discs', label: 'Marble Discs', icon: '🪩' },
                    { id: 'hoops', label: 'Gold Hoops', icon: '⭕' },
                    { id: 'studs', label: 'Gold Studs', icon: '✨' },
                    { id: 'crestRings', label: 'Crest Rings', icon: '💍' },
                    { id: 'discsRings', label: 'Discs + Rings', icon: '👑' },
                    { id: 'hoopsRings', label: 'Hoops + Rings', icon: '🔥' },
                  ] as { id: EarringType; label: string; icon?: string }[]
                ).map((item) => (
                  <PillOption
                    key={item.id}
                    label={item.label}
                    icon={item.icon}
                    active={config.earrings === item.id}
                    onClick={() => onChangeConfig({ earrings: item.id })}
                  />
                ))}
              </div>
            )}

            {activeCategory === 'face' && (
              <div
                className={`grid grid-cols-2 gap-x-5 gap-y-1.5 sm:grid-cols-4 ${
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

            {activeCategory === 'studio' && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-3">
                  <span className="w-11 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                    BG
                  </span>
                  <SwatchRow
                    swatches={BG_SWATCHES}
                    selected={config.bgColor}
                    onSelect={(bgColor) => onChangeConfig({ bgColor, bgMode: 'studio' })}
                    allowCustom
                  />
                </div>

                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-0.5 py-1">
                  <span className="mr-1 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                    Light
                  </span>
                  {(
                    [
                      { id: 'apple', label: 'Apple', icon: '☀️' },
                      { id: 'warm', label: 'Golden', icon: '🌅' },
                      { id: 'neon', label: 'Neon', icon: '⚡' },
                      { id: 'rim', label: 'Rim', icon: '🌈' },
                      { id: 'noir', label: 'Noir', icon: '🎬' },
                    ] as { id: LightingPreset; label: string; icon: string }[]
                  ).map((l) => (
                    <PillOption
                      key={l.id}
                      label={l.label}
                      icon={l.icon}
                      active={config.lighting === l.id}
                      onClick={() => onChangeConfig({ lighting: l.id })}
                    />
                  ))}

                  <span className="mx-1 h-4 w-px shrink-0 bg-black/10" />

                  <button
                    onClick={() => onChangeConfig({ showAnimeFx: !config.showAnimeFx })}
                    title="Toggle 3D Anime Expression FX props"
                    className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-[12px] font-medium transition ${
                      config.showAnimeFx
                        ? 'bg-[#AF52DE]/12 text-[#AF52DE] ring-1.5 ring-[#AF52DE]'
                        : 'bg-[#F2F2F7] text-[#6E6E73] hover:bg-[#E5E5EA]'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>FX</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
