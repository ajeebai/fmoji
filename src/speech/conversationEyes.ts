export interface ConversationEyes {
  x: number
  y: number
  blink: number
  brow: number
}

const holds = [
  { at: 0, x: 0.02, y: 0.01 },
  { at: 0.44, x: 0.27, y: -0.08 },
  { at: 0.91, x: 0.035, y: 0.01 },
  { at: 1.58, x: -0.23, y: 0.11 },
  { at: 1.94, x: -0.018, y: -0.018 },
  { at: 2.57, x: 0.12, y: -0.15 },
  { at: 2.94, x: 0.02, y: 0.01 },
]

function ease(x: number) {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

/** Fixate mostly toward the listener, with brief glances and asymmetric blink timing. */
export function sampleConversationEyes(time: number, duration: number, out: ConversationEyes) {
  const clock = Math.max(0, Math.min(duration, time))
  const phase = clock % 3.29
  let index = holds.findIndex(({ at }) => at > phase) - 1
  if (index < 0) index = holds.length - 1
  const current = holds[index]
  const previous = holds[index - 1] ?? current
  const shift = ease((phase - current.at) / 0.11)
  const nearEnd = ease((duration - clock) / 0.24)
  out.x = (previous.x + (current.x - previous.x) * shift + 0.007 * Math.sin(phase * 15)) * nearEnd
  out.y = (previous.y + (current.y - previous.y) * shift + 0.004 * Math.cos(phase * 12)) * nearEnd
  const blinkTime = clock % 3.47 - 1.37
  out.blink = blinkTime < 0 ? ease((blinkTime + 0.072) / 0.072) : 1 - ease(blinkTime / 0.11)
  out.brow = 0.025 + 0.09 * ease(1 - Math.abs(phase - 0.44) / 0.24) + 0.04 * ease(1 - Math.abs(phase - 2.17) / 0.19)
  return out
}
