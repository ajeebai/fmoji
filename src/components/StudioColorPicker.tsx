import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Pipette, X } from 'lucide-react'

const clamp = (value: number) => Math.max(0, Math.min(1, value))
const validHex = /^#[\da-f]{6}$/i

type HSV = { h: number; s: number; v: number }

function fromHex(hex: string): HSV {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const [r, g, b] = channels
  const v = Math.max(r, g, b)
  const chroma = v - Math.min(r, g, b)
  const sector = chroma === 0 ? 0 : v === r ? (g - b) / chroma : v === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4
  return { h: (sector * 60 + 360) % 360, s: v ? chroma / v : 0, v }
}

function toHex({ h, s, v }: HSV) {
  const mix = (n: number) => {
    const k = (n + h / 60) % 6
    const channel = v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))
    return Math.round(channel * 255).toString(16).padStart(2, '0')
  }
  return `#${mix(5)}${mix(3)}${mix(1)}`
}

export function StudioColorPicker({ label, value, onChange, compact = false }: {
  label: string; value: string; onChange: (value: string) => void; compact?: boolean
}) {
  const id = useId()
  const anchor = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ left: 12, top: 12 })
  const [hsv, setHsv] = useState(() => fromHex(value))
  const [hex, setHex] = useState(value)

  const reveal = () => {
    if (open) {
      setOpen(false)
      return
    }
    const rect = anchor.current!.getBoundingClientRect()
    const panelWidth = Math.min(222, window.innerWidth - 24)
    const left = Math.max(12, Math.min(rect.left + rect.width / 2 - panelWidth / 2, window.innerWidth - panelWidth - 12))
    const top = rect.bottom + 224 < window.innerHeight ? rect.bottom + 8 : Math.max(12, rect.top - 225)
    setPosition({ left, top })
    setHsv(fromHex(value))
    setHex(value)
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    panel.current?.focus({ preventScroll: true })
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel.current?.contains(event.target) && !anchor.current?.contains(event.target)) {
        setOpen(false)
      }
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
      anchor.current?.focus({ preventScroll: true })
    }
    const resize = () => setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape, true)
    window.addEventListener('resize', resize)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('resize', resize)
    }
  }, [open])

  const select = (next: HSV) => {
    const color = toHex(next)
    setHsv(next)
    setHex(color)
    onChange(color)
  }
  const pickPoint = (event: React.PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    select({ h: hsv.h, s: clamp((event.clientX - bounds.left) / bounds.width),
      v: 1 - clamp((event.clientY - bounds.top) / bounds.height) })
  }

  return <>
    <button ref={anchor} type="button" title={label} aria-label={label} aria-expanded={open}
      aria-haspopup="dialog" aria-controls={open ? id : undefined} onClick={reveal}
      className={`studio-color-trigger ${compact ? 'studio-color-trigger-compact' : ''}`}>
      <span style={{ background: value }} /><Pipette aria-hidden="true" />
    </button>
    {open && createPortal(
      <div ref={panel} id={id} role="dialog" aria-label={label} tabIndex={-1} className="studio-color-panel" style={position}>
        <div className="studio-color-heading"><span>{label}</span>
          <button type="button" aria-label="Close color picker" onClick={() => { setOpen(false); anchor.current?.focus() }}><X size={13} /></button>
        </div>
        <div className="studio-color-field" style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
          onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); pickPoint(event) }}
          onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) pickPoint(event) }}>
          <span aria-hidden="true" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: value }} />
        </div>
        <input type="range" aria-label="Hue" className="studio-color-hue" min={0} max={359} value={Math.round(hsv.h) % 360}
          onChange={(event) => select({ ...hsv, h: Number(event.target.value) })} />
        <label className="studio-color-hex"><span style={{ background: value }} aria-hidden="true" />
          <input type="text" aria-label={`${label} hex`} value={hex} maxLength={7} spellCheck={false}
            autoComplete="off" onBlur={() => { if (!validHex.test(hex)) setHex(value) }}
            onChange={(event) => {
              const draft = event.target.value
              setHex(draft)
              if (validHex.test(draft)) { setHsv(fromHex(draft)); onChange(draft.toLowerCase()) }
            }} />
        </label>
      </div>, document.body)}
  </>
}
