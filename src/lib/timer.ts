// Rest timer state lives in localStorage so it survives app reloads.
const KEY = 'restTimer'

export interface TimerState {
  endAt: number
  total: number
}

type Listener = (s: TimerState | null) => void
const listeners = new Set<Listener>()
let audio: AudioContext | null = null

export function getTimer(): TimerState | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    return null
  }
}

function set(s: TimerState | null) {
  if (s) localStorage.setItem(KEY, JSON.stringify(s))
  else localStorage.removeItem(KEY)
  listeners.forEach((l) => l(s))
}

/** Must be called from a tap handler at least once: iOS only allows audio started by a user gesture. */
export function unlockAudio() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    /* no audio support */
  }
}

export function startTimer(sec: number) {
  unlockAudio()
  set({ endAt: Date.now() + sec * 1000, total: sec })
}

export function addTime(sec: number) {
  const t = getTimer()
  if (t) set({ endAt: Math.max(Date.now(), t.endAt + sec * 1000), total: Math.max(1, t.total + sec) })
}

export const stopTimer = () => set(null)

export function subscribe(l: Listener) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function alarm(sound: boolean) {
  navigator.vibrate?.([300, 120, 300, 120, 300])
  if (!sound || !audio) return
  const t0 = audio.currentTime
  for (let i = 0; i < 3; i++) {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.frequency.value = 880
    gain.gain.setValueAtTime(0.0001, t0 + i * 0.3)
    gain.gain.exponentialRampToValueAtTime(0.4, t0 + i * 0.3 + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.3 + 0.22)
    osc.connect(gain).connect(audio.destination)
    osc.start(t0 + i * 0.3)
    osc.stop(t0 + i * 0.3 + 0.25)
  }
}
