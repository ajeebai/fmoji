import { sampleConversationEyes } from '../speech/conversationEyes'
import { sampleGreetingEyes, sampleGreetingMouth, sampleGreetingPresence } from '../speech/greetingPerformance'
import greetingTiming from '../speech/greeting.json'
import { useEffect, useRef, useState } from 'react'
import type { MutableRefObject } from 'react'
import { Pause, Play, Square } from 'lucide-react'
import {
  loadSpeechSamples, makeMouthPose, MOUTH_CHANNELS, sampleSpeech, setMouthPose, SPEECH_DRILLS,
} from '../speech/visemes'
import type { SpeechDrive, SpeechSample, Viseme } from '../speech/visemes'

const buttonStyle = 'flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold'

export function SpeechPanel({ driveRef, onAudition }: {
  driveRef: MutableRefObject<SpeechDrive | null>
  onAudition: () => void
}) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const greetingAudio = useRef<HTMLAudioElement | null>(null)
  const poseRef = useRef(makeMouthPose())
  const gazeRef = useRef({ x: 0, y: 0, blink: 0, brow: 0.03 })
  const presenceRef = useRef({ weight: 0, listening: 0, pitch: 0, yaw: 0, roll: 0 })
  const [samples, setSamples] = useState<SpeechSample[]>([])
  const [selected, setSelected] = useState('')
  const [mode, setMode] = useState<'audio' | 'greeting' | Viseme | null>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [canScrub, setCanScrub] = useState(false)
  const [amount, setAmount] = useState(1)
  const [muted, setMuted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sample = samples.find(({ id }) => id === selected) ?? samples[0]
  const greeting = samples.find(({ id }) => id === greetingTiming.sample)
  const reviewing = mode === 'greeting'
  const duration = reviewing && greeting ? greeting.duration + greetingTiming.lead + greetingTiming.tail : sample?.duration ?? 0

  useEffect(() => {
    const abort = new AbortController()
    loadSpeechSamples(abort.signal).then((loaded) => {
      if (!abort.signal.aborted) setSamples(loaded)
    }, () => {
      if (!abort.signal.aborted) setError('Speech samples could not load. Reopen Speech to retry.')
    })
    return () => abort.abort()
  }, [])

  useEffect(() => {
    const audio = audioRef.current
    return () => {
      audio?.pause()
      clearGreeting()
    }
  }, [])

  function clearGreeting() {
    const audio = greetingAudio.current
    if (!audio) return
    greetingAudio.current = null
    audio.onended = audio.ontimeupdate = null
    audio.pause()
  }

  const stop = () => {
    clearGreeting()
    const audio = audioRef.current
    if (audio) {
      audio.pause()
      if (audio.readyState > 0) audio.currentTime = 0
    }
    setPlaying(false)
    setTime(0)
    setMode(null)
  }

  useEffect(() => {
    const drive: SpeechDrive = {
      read: () => {
        if (!mode) return null
        const pose = poseRef.current
        if (mode === 'greeting') {
          const audio = greetingAudio.current
          return audio && greeting ? sampleGreetingMouth(audio.currentTime, greeting, amount, pose) : null
        }
        if (mode === 'audio') {
          const audio = audioRef.current
          return audio && sample ? sampleSpeech(sample, audio.currentTime, pose, amount) : null
        }
        setMouthPose(pose, mode)
        for (const key of MOUTH_CHANNELS) {
          if (key !== 'speechSeal' && key !== 'speechBite') pose[key] *= amount
        }
        return pose
      },
      eyes: () => {
        if (!mode) return null
        if (mode === 'greeting') {
          const audio = greetingAudio.current
          return audio && greeting ? sampleGreetingEyes(audio.currentTime, greeting.duration, gazeRef.current) : null
        }
        const audio = audioRef.current
        if (mode === 'audio' && sample && audio) {
          return sampleConversationEyes(audio.currentTime, sample.duration, gazeRef.current)
        }
        return { x: 0, y: 0, blink: 0, brow: 0.03 }
      },
      presence: () => {
        const audio = greetingAudio.current
        return mode === 'greeting' && audio && greeting
          ? sampleGreetingPresence(audio.currentTime, greeting.duration, presenceRef.current) : null
      },
      stop,
    }
    driveRef.current = drive
    return () => {
      if (driveRef.current === drive) driveRef.current = null
    }
  }, [mode, sample, greeting, amount, driveRef])

  const turnPlayback = async () => {
    const audio = audioRef.current
    if (!audio || !sample) return
    if (reviewing) stop()
    if (!audio.paused) {
      audio.pause()
      return
    }
    onAudition()
    setError(null)
    setMode('audio')
    try {
      await audio.play()
    } catch {
      setMode(null)
      setError('Could not play the speech sample. Try Play again.')
    }
  }

  const playGreeting = () => {
    if (!greeting) return
    if (reviewing) {
      stop()
      return
    }
    onAudition()
    stop()
    setError(null)
    const audio = new Audio('/speech/greeting-performance.wav')
    greetingAudio.current = audio
    audio.muted = muted
    audio.ontimeupdate = () => setTime(audio.currentTime)
    audio.onended = stop
    setMode('greeting')
    audio.play().catch(() => {
      if (greetingAudio.current !== audio) return
      stop()
      setError('Could not play the greeting. Try again.')
    })
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={playGreeting} disabled={!greeting}
          className={`${buttonStyle} bg-[#342751] text-white disabled:opacity-40`}>
          {reviewing ? <Square className="h-3 w-3" aria-hidden="true" /> : <Play className="h-3 w-3" aria-hidden="true" />}
          {reviewing ? 'Stop greeting' : 'Play greeting'}
        </button>
        <button type="button" aria-pressed={muted} onClick={() => {
          const audio = greetingAudio.current
          if (audio) audio.muted = !muted
          setMuted(!muted)
        }} className={`${buttonStyle} bg-[#F2F2F7] text-[#3A3A3C]`}>
          Mute audio
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={turnPlayback}
          disabled={!sample}
          className={`${buttonStyle} bg-[#342751] text-white disabled:opacity-40`}
        >
          {playing ? <Pause className="h-3 w-3" aria-hidden="true" /> : <Play className="h-3 w-3" aria-hidden="true" />}
          {playing ? 'Pause speech' : 'Play speech'}
        </button>
        <button onClick={stop} aria-label="Stop speech" disabled={!mode} className={`${buttonStyle} bg-[#F2F2F7] text-[#3A3A3C] disabled:opacity-40`}>
          <Square className="h-3 w-3" aria-hidden="true" />
          Stop
        </button>
        <select
          aria-label="Speech sample"
          value={sample?.id ?? ''}
          onChange={(event) => {
            stop()
            setError(null)
            setCanScrub(false)
            setSelected(event.target.value)
          }}
          className="h-8 max-w-full rounded-full bg-[#F2F2F7] px-2 text-xs font-medium text-[#3A3A3C]"
        >
          {!sample && <option value="">Loading speech…</option>}
          {samples.map((line) => <option key={line.id} value={line.id}>{line.text}</option>)}
        </select>
        <label className="flex w-36 items-center gap-2 text-xs text-[#52525B]">
          Intensity
          <input type="range" min={0.5} max={1} step={0.05} value={amount}
            onChange={(event) => setAmount(Number(event.target.value))} className="w-full" />
        </label>
      </div>
      {sample && (
        <label className="flex items-center gap-2 text-[11px] font-medium text-[#52525B]">
          Speech position
          <input
            type="range"
            aria-label="Speech position"
            min={0}
            max={duration}
            step={0.01}
            value={Math.min(time, duration)}
            disabled={!reviewing && !canScrub}
            onChange={(event) => {
              const audio = reviewing ? greetingAudio.current : audioRef.current
              if (!audio || audio.readyState === 0) return
              const next = Number(event.target.value)
              onAudition()
              if (!reviewing) setMode('audio')
              audio.currentTime = next
              setTime(next)
            }}
            className="min-w-0 flex-1"
          />
          <output className="w-9 text-right tabular-nums">{time.toFixed(2)}s</output>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-1 py-0.5">
        {SPEECH_DRILLS.map(({ name, shape }) => (
          <button
            key={shape}
            aria-pressed={mode === shape}
            onClick={() => {
              onAudition()
              clearGreeting()
              audioRef.current?.pause()
              setMode(mode === shape ? null : shape)
            }}
            className={`${buttonStyle} h-7 ${mode === shape ? 'bg-[#342751] text-white' : 'bg-[#F2F2F7] text-[#52525B]'}`}
          >{name}</button>
        ))}
      </div>
      {error && <p role="alert" className="text-xs text-[#B42318]">{error}</p>}
      <audio
        ref={audioRef}
        src={sample?.audio}
        muted={muted}
        preload="auto"
        onLoadedMetadata={() => setCanScrub(true)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={stop}
        onError={() => {
          stop()
          setError('Could not load the audio for this sample.')
        }}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
      />
    </div>
  )
}
