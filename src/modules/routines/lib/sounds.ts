import { useState } from 'react'

/** The player's sounds. Which ones are on is kept on this device. */
export type Sound = 'end' | 'half' | 'say'

const KEYS: Record<Sound, string> = { end: 'life-app.routines.sound', half: 'life-app.routines.halfway', say: 'life-app.routines.say' }
/** The sound when time is up is on until it's turned off; the others are off until they're turned on. */
const isOn = (s: Sound) => (s === 'end' ? localStorage.getItem(KEYS.end) !== 'off' : localStorage.getItem(KEYS[s]) === 'on')

export function useSounds() {
  const [on, setOn] = useState<Record<Sound, boolean>>(() => ({ end: isOn('end'), half: isOn('half'), say: isOn('say') }))
  const set = (s: Sound, value: boolean) => {
    localStorage.setItem(KEYS[s], value ? 'on' : 'off')
    setOn((x) => ({ ...x, [s]: value }))
  }
  return { on, set }
}

/** Two rising notes when a step's time is up; one soft low one halfway. */
const NOTES = { end: [880, 1175], half: [587] }

export function chime(kind: keyof typeof NOTES) {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    NOTES[kind].forEach((f, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = f
      o.type = 'sine'
      const t = ctx.currentTime + i * 0.22
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(kind === 'half' ? 0.15 : 0.25, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + 0.65)
    })
    setTimeout(() => ctx.close(), 1500)
  } catch {
    /* no sound available */
  }
}

/** Read something out loud, instead of whatever was still being read. */
export function say(text: string) {
  if (!('speechSynthesis' in window)) return
  speechSynthesis.cancel()
  speechSynthesis.speak(new SpeechSynthesisUtterance(text))
}
