import { useCallback, useEffect, useRef, useState } from 'react'
import { sampleConversationEyes } from '../speech/conversationEyes'
import settings from '../speech/serviceBell.json'
import { loadSpeechSamples, makeMouthPose, sampleSpeech } from '../speech/visemes'
import type { SpeechDrive, SpeechSample } from '../speech/visemes'

export type BellPerformance = { time: () => number; drive: SpeechDrive }

export function useServiceBell(enabled: boolean) {
  const performanceRef = useRef<BellPerformance | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const sampleRef = useRef<SpeechSample | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  const stop = useCallback(() => {
    performanceRef.current = null
    audioRef.current?.pause()
  }, [])

  useEffect(() => {
    setReady(false)
    setError('')
    if (!enabled) return
    const abort = new AbortController()
    const audio = new Audio('/speech/service-bell.wav')
    audio.preload = 'auto'
    audio.onended = stop
    audio.onerror = () => {
      stop()
      setReady(false)
      setError('The bell audio could not load.')
    }
    audioRef.current = audio
    loadSpeechSamples(abort.signal).then((samples) => {
      if (abort.signal.aborted) return
      sampleRef.current = samples.find(({ id }) => id === settings.sample) ?? null
      setReady(Boolean(sampleRef.current) && !audio.error)
      if (!sampleRef.current) setError('The bell reply could not load.')
    }, () => {
      if (!abort.signal.aborted) setError('The bell reply could not load.')
    })
    return () => {
      abort.abort()
      stop()
      audio.onended = audio.onerror = null
      audio.removeAttribute('src')
      audio.load()
      audioRef.current = sampleRef.current = null
    }
  }, [enabled, stop])

  const ring = useCallback(() => {
    const audio = audioRef.current
    const sample = sampleRef.current
    if (!audio || !sample) return
    const mouth = makeMouthPose()
    const gaze = { x: 0, y: 0, blink: 0, brow: 0 }
    const time = () => audio.currentTime
    const replyTime = () => time() - settings.lead
    const performance = {
      time,
      drive: {
        read: () => replyTime() >= 0 ? sampleSpeech(sample, replyTime(), mouth) : null,
        eyes: () => sampleConversationEyes(replyTime(), sample.duration, gaze),
        stop,
      },
    }
    setError('')
    audio.currentTime = 0
    performanceRef.current = performance
    audio.play().catch(() => {
      if (performanceRef.current !== performance) return
      stop()
      setError('Could not ring the bell. Try again.')
    })
  }, [stop])

  return { performanceRef, ready: enabled && ready, error, ring, stop }
}
