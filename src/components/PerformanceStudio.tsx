import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, Crosshair, Download, Mic, MicOff, Pause, Play, RotateCcw, ScanFace, SlidersHorizontal, Trash2, Video, VideoOff, X } from 'lucide-react'
import type { useFaceTracker } from '../hooks/useFaceTracker'
import type { MemojiConfig, SceneExporter } from '../types'
import type { Pose } from '../performance/face'
import { canRecord, poseAt, recordTake, TIME_LIMIT, type Take } from '../performance/recorder'
import './performance.css'

export type StudioTake = Take & { config: MemojiConfig }
type Tracker = ReturnType<typeof useFaceTracker>
type Props = {
  avatarReady: boolean
  tracker: Tracker
  exporter: React.RefObject<SceneExporter>
  config: MemojiConfig
  review: StudioTake | null
  onTake: (take: StudioTake) => void
  onUse: (pose: Pose, config: MemojiConfig) => void
  onNew: () => void
  onExit: () => void
  onDiscard: () => void
  onCenter: () => void
}

const clock = (t: number) => [Math.floor(t / 60), Math.floor(t % 60)]
  .map(n => String(n).padStart(2, '0')).join(':')

function Review({ take, onNew, onUse, onExit, onDiscard }: {
  take: StudioTake
} & Pick<Props, 'onNew' | 'onUse' | 'onExit' | 'onDiscard'>) {
  const video = useRef<HTMLVideoElement>(null)
  const [url, setUrl] = useState('')
  const [playing, setPlaying] = useState(false)
  const [decoded, setDecoded] = useState(false)
  const [time, setTime] = useState(0)
  const [error, setError] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const format = take.video.type.startsWith('video/mp4') ? 'mp4' : 'webm'

  useEffect(() => {
    const src = URL.createObjectURL(take.video)
    setUrl(src)
    return () => URL.revokeObjectURL(src)
  }, [take])
  useEffect(() => {
    if (!playing) return
    let id = 0
    const sync = () => {
      setTime(video.current?.currentTime ?? 0)
      id = requestAnimationFrame(sync)
    }
    sync()
    return () => cancelAnimationFrame(id)
  }, [playing])
  const toggle = () => {
    const player = video.current
    if (player?.paused) {
      if (player.ended) player.currentTime = 0
      player.play().catch(error => {
        if (error.name !== 'AbortError') setError(true)
      })
    } else player?.pause()
  }
  return <>
    <div className="take-header">
      <button className="take-button" onClick={onExit}><ArrowLeft /> Wardrobe</button>
      <div className="take-status">Last take</div>
      <button className="take-button" onClick={onNew}><RotateCcw /> New take</button>
    </div>
    <video ref={video} className="take-review" aria-label="Recorded performance" playsInline preload="auto"
      poster={time === 0 && !playing ? take.poster : undefined}
      onLoadedData={() => setDecoded(true)}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onTimeUpdate={e => setTime(e.currentTarget.currentTime)}
      onClick={toggle} onError={() => setError(true)} src={url || undefined} />
    <div className="take-footer">
      <div className="take-scrub">
        <button onClick={toggle} aria-label={playing ? 'Pause take' : 'Play take'} disabled={error}>
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </button>
        <span>{clock(time)}</span>
        <div className="take-film">
          <img src={take.strip} alt="" />
          <input type="range" min="0" max={take.duration} step="0.01" value={Math.min(time, take.duration)}
            aria-label="Scrub take" disabled={error || !decoded}
            onChange={event => {
              const t = event.currentTarget.valueAsNumber
              video.current!.pause()
              video.current!.currentTime = t
              setTime(t)
            }} />
        </div>
        <span>{clock(take.duration)}</span>
        {take.voice ? <Mic aria-label="With voice" /> : <MicOff aria-label="Silent" />}
      </div>
      <div className="take-actions">
        {confirm ? <>
          <button className="take-button" onClick={() => setConfirm(false)}>Keep take</button>
          <button className="take-button danger" onClick={onDiscard}>Delete take</button>
        </> : <>
          <button className="take-button" onClick={() => setConfirm(true)} aria-label="Discard take"><Trash2 /></button>
          <button className="take-button" disabled={error || !decoded} onClick={() => {
            const player = video.current!
            player.pause()
            onUse(poseAt(take.frames, player.currentTime), take.config)
          }}><ScanFace /> Use pose</button>
          <a className="take-button primary" download={'fetumoji-take.' + format} href={url}>
            <Download /> Save video
          </a>
        </>}
      </div>
      <p>{error ? 'Preview unavailable. Save the video to play it on your device.' :
        'Save before recording again or closing this page.'}</p>
    </div>
  </>
}

export function PerformanceStudio({ avatarReady, tracker, exporter, config, review, onTake, onUse, onExit, onNew, onDiscard, onCenter }: Props) {
  const [phase, setPhase] = useState<'idle' | 'arming' | 'recording' | 'saving'>('idle')
  const [voice, setVoice] = useState(true)
  const [selfView, setSelfView] = useState(false)
  const [settings, setSettings] = useState(false)
  const [strength, setStrength] = useState(tracker.strength.current)
  const [centered, setCentered] = useState(false)
  const [problem, setProblem] = useState('')
  const attempt = useRef(0)
  const recording = useRef<ReturnType<typeof recordTake> | null>(null)
  const timer = useRef<HTMLSpanElement>(null)
  const meter = useRef<HTMLDivElement>(null)
  const ring = useRef<SVGCircleElement>(null)
  const live = avatarReady && tracker.status === 'tracking'
  const busy = phase !== 'idle'
  const active = phase === 'recording'
  const finish = useCallback(() => {
    if (recording.current) {
      setPhase('saving')
      recording.current.stop()
    } else {
      attempt.current++
      setPhase('idle')
    }
  }, [])

  useEffect(() => () => {
    attempt.current++
    recording.current?.stop()
  }, [])
  useEffect(() => {
    if (!centered) return
    const id = window.setTimeout(() => setCentered(false), 1350)
    return () => clearTimeout(id)
  }, [centered])
  useEffect(() => {
    if (!live && phase === 'arming') finish()
    if (tracker.error && active) finish()
  }, [live, phase, tracker.error, active, finish])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (settings) setSettings(false)
      else if (busy) finish()
      else onExit()
    }
    const hide = () => {
      if (document.hidden && busy) finish()
    }
    window.addEventListener('keydown', key)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('keydown', key)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [settings, busy, finish, onExit])

  const pose = () => ({ shapes: tracker.liveShapesRef.current, head: tracker.liveHeadRef.current })
  const start = async () => {
    if (!live || busy) return
    const id = ++attempt.current
    setSettings(false)
    setProblem('')
    setPhase('arming')
    let mic: MediaStream | null = null
    try {
      if (voice) {
        try {
          mic = await navigator.mediaDevices.getUserMedia({ video: false, audio: { channelCount: 1 } })
          if (!mic.getAudioTracks().length) throw new Error()
        } catch {
          throw new Error('Microphone unavailable. Allow access or turn off Voice to record silently.')
        }
      }
      if (id !== attempt.current) return
      const canvas = exporter.current?.recordingCanvas()
      if (!canvas) throw new Error('Wait for the character to finish loading.')
      const capture = recordTake(canvas, config.bgColor, mic, pose, (elapsed, level) => {
        if (timer.current) timer.current.textContent = clock(elapsed)
        if (ring.current) ring.current.style.strokeDashoffset = String(100 - 100 * elapsed / TIME_LIMIT)
        if (meter.current) {
          const bars = meter.current.children
          for (let i = 0; i < bars.length - 1; i++) {
            (bars[i] as HTMLElement).style.height = (bars[i + 1] as HTMLElement).style.height
          }
          const last = bars[bars.length - 1] as HTMLElement | undefined
          if (last) last.style.height = (3 + 19 * level) + 'px'
        }
        if (elapsed >= TIME_LIMIT) finish()
      })
      recording.current = capture
      setPhase('recording')
      const take = await capture.done
      if (id === attempt.current) onTake({ ...take, config })
    } catch (error) {
      if (id === attempt.current) setProblem(error instanceof Error ? error.message : 'Could not start recording.')
    } finally {
      mic?.getTracks().forEach(track => track.stop())
      if (id === attempt.current) {
        recording.current = null
        setPhase('idle')
      }
    }
  }

  if (review) return <section className="take-studio" aria-label="Review take">
    <Review {...{ take: review, onNew, onUse, onExit, onDiscard }} />
  </section>

  return <section className="take-studio" aria-label="Performance studio" data-recording={active || undefined}>
    <div className="take-header">
      <button className="take-button" onClick={busy ? finish : onExit}
        aria-label={active ? 'Finish take' : busy ? 'Cancel' : tracker.isLoading ? 'Cancel camera startup' : 'Stop live camera'}>
        <ArrowLeft /> {active ? 'Finish' : busy || tracker.isLoading ? 'Cancel' : 'Wardrobe'}
      </button>
      <div className="take-status" role="status" data-ready={live}>
        <i />{tracker.error ? 'Camera off' : tracker.isLoading ? 'Starting camera…' : !avatarReady ? 'Preparing avatar…' : !live ? 'Waiting for a face'
          : centered ? 'Centered' : active ? 'Recording' : 'Tracking face'}
      </div>
      <div className="take-options">
        <button className="take-button" onClick={() => setSelfView(!selfView)} aria-pressed={selfView}
          aria-label="Self view" title="Show or hide your camera preview">
          {selfView ? <Video /> : <VideoOff />}<span>Self view</span>
        </button>
        <button className="take-button" disabled={busy} aria-label="Adjust expressions" aria-expanded={settings}
          onClick={() => setSettings(!settings)} title="Expression strength"><SlidersHorizontal /></button>
        {settings && <div className="take-settings">
          <label htmlFor="strength">Expression strength <output>{Math.round(strength * 100)}%</output></label>
          <input id="strength" type="range" value={strength} min="0.65" max="1.55" step="0.05"
            onChange={e => { tracker.strength.current = e.target.valueAsNumber; setStrength(tracker.strength.current) }} />
          <div><span>Subtle</span><button onClick={() => { tracker.strength.current = 1; setStrength(1) }}>Reset</button><span>Bold</span></div>
        </div>}
      </div>
    </div>
    <video ref={tracker.videoRef} playsInline muted aria-label="Camera preview" className="take-self" data-shown={selfView && tracker.isActive} />
    {tracker.error ? (
      <div role="alert" className="take-error">
        <VideoOff />
        <p>{tracker.error}</p>
        <div className="take-actions">
          <button className="take-button primary" onClick={tracker.start}>Try again</button>
          <button className="take-button" onClick={onExit} aria-label="Dismiss camera error"><X /></button>
        </div>
      </div>
    ) : <div className="take-footer">
      {problem && <div role="alert" className="take-problem">{problem}</div>}
      <div className="take-deck">
        {busy ? <div className="take-time"><span ref={timer}>00:00</span> / 01:00</div> :
          <button className="take-button" aria-pressed={voice} aria-label="Record voice"
            onClick={() => { setVoice(!voice); setProblem('') }}>
            {voice ? <Mic /> : <MicOff />}{voice ? 'Voice on' : 'Voice off'}
          </button>}
        <button className="take-shutter" aria-label={active ? 'Stop recording' : busy ? 'Cancel recording' : voice ? 'Record with voice' : 'Record silently'}
          disabled={phase === 'saving' || (!busy && (!live || !canRecord()))} onClick={busy ? finish : start}>
          <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="29" />
            {active && <circle ref={ring} className="take-progress" cx="32" cy="32" r="29" pathLength="100" />}</svg>
          <i />
        </button>
        {busy ? <div className="take-level" ref={meter} aria-label={voice ? 'Microphone level' : 'Silent recording'}>
          {voice ? Array.from({ length: 18 }, (_, i) => <i key={i} />) : <MicOff />}
        </div> :
          <button className="take-button" disabled={!live} onClick={() => {
            tracker.recenter()
            onCenter()
            setCentered(true)
          }} title="Relax your face and look straight ahead">
            {centered ? <Check /> : <Crosshair />} Recenter
          </button>}
      </div>
      <p>{phase === 'arming' ? 'Waiting for microphone permission…' : phase === 'saving' ? 'Preparing playback…' :
        active ? (live ? 'Tap the square to finish your take.' : 'Move back into view. Recording continues.') :
        !canRecord() ? 'Recording unavailable in this browser. You can still use a pose.' :
        '60s max · Avatar' + (voice ? ' and voice' : ' only') + ' · Recorded on this device'}</p>
      {!busy && <button className="take-pose" disabled={!live} onClick={() => onUse(pose(), config)}>
        <ScanFace /> Use pose
      </button>}
    </div>}
  </section>
}
