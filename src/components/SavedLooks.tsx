import { useEffect, useRef, useState } from 'react'
import { Bookmark, BookmarkPlus, ChevronUp } from 'lucide-react'

export function SavedLooks({ names, onSave, onLoad }: {
  names: string[]
  onSave: (name: string) => string | null
  onLoad: (name: string) => void
}) {
  const [naming, setNaming] = useState(false)
  const [browsing, setBrowsing] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const footer = useRef<HTMLDivElement>(null)
  const browseButton = useRef<HTMLButtonElement>(null)
  const saveButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!browsing) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !footer.current?.contains(event.target)) setBrowsing(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [browsing])

  const closeNaming = () => {
    setNaming(false)
    setName('')
    setError(null)
    requestAnimationFrame(() => saveButton.current?.focus())
  }

  return (
    <div
      ref={footer}
      className="relative"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        if (naming) closeNaming()
        if (browsing) {
          setBrowsing(false)
          browseButton.current?.focus()
        }
      }}
    >
      {naming ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const problem = onSave(name.trim())
            if (problem) setError(problem)
            else closeNaming()
          }}
        >
          <input
            autoFocus
            aria-label="Look name"
            maxLength={40}
            placeholder="Look name"
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setError(null)
            }}
            className="h-9 min-w-24 flex-1 rounded-xl border border-black/15 bg-white px-2.5 text-xs"
          />
          <button type="submit" disabled={!name.trim()} className="rounded-full bg-[#007AFF] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
            Save
          </button>
          <button type="button" onClick={closeNaming} className="px-1 text-xs text-[#52525B]">Cancel</button>
          {error && <span role="alert" className="w-full text-xs text-[#B42318]">{error}</span>}
        </form>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            ref={browseButton}
            type="button"
            onClick={() => setBrowsing((open) => !open)}
            aria-expanded={browsing}
            aria-controls="studio-saved-looks"
            className="flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-[#F2F2F7] px-2 text-xs font-semibold text-[#1D1D1F] hover:bg-[#E5E5EA]"
          >
            <Bookmark aria-hidden="true" className="h-3.5 w-3.5" />
            Saved looks
            <ChevronUp aria-hidden="true" className={`h-3 w-3 opacity-60 ${browsing ? 'rotate-180' : ''}`} />
          </button>
          <button
            ref={saveButton}
            type="button"
            onClick={() => {
              setBrowsing(false)
              setNaming(true)
            }}
            className="flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-[#007AFF] px-3 text-xs font-semibold text-white hover:bg-[#0071E3]"
          >
            <BookmarkPlus aria-hidden="true" className="h-3.5 w-3.5" />
            Save look
          </button>
        </div>
      )}
      <div id="studio-saved-looks" hidden={!browsing} className="absolute inset-x-0 bottom-[calc(100%+12px)] z-10 max-h-[min(220px,36dvh)] overflow-y-auto rounded-2xl border border-black/10 bg-white p-1.5 shadow-lg">
        {names.length ? names.map((savedName) => (
          <button
            key={savedName}
            type="button"
            onClick={() => {
              onLoad(savedName)
              setBrowsing(false)
              browseButton.current?.focus()
            }}
            className="block w-full break-words rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1D1D1F] hover:bg-[#F2F2F7]"
          >
            {savedName}
          </button>
        )) : (
          <p className="px-3 py-2 text-xs text-[#52525B]">No saved looks yet.</p>
        )}
      </div>
    </div>
  )
}
