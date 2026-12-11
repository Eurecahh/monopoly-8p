export type GameSound = 'dice' | 'purchase' | 'upgrade' | 'card' | 'alert' | 'victory'

type Note = [frequency: number, start: number, duration: number]

const cues: Record<GameSound, { wave: OscillatorType; notes: Note[] }> = {
  dice: { wave: 'triangle', notes: [[165, 0, 0.05], [223, 0.065, 0.05], [178, 0.125, 0.05], [315, 0.19, 0.12]] },
  purchase: { wave: 'sine', notes: [[554, 0, 0.12], [830, 0.08, 0.20]] },
  upgrade: { wave: 'triangle', notes: [[392, 0, 0.16], [523, 0.09, 0.16], [659, 0.18, 0.23]] },
  card: { wave: 'sine', notes: [[740, 0, 0.14], [440, 0.09, 0.19]] },
  alert: { wave: 'triangle', notes: [[330, 0, 0.16], [220, 0.14, 0.21]] },
  victory: { wave: 'sine', notes: [[523, 0, 0.22], [659, 0.12, 0.22], [784, 0.24, 0.24], [1047, 0.38, 0.42]] },
}

let context: AudioContext | undefined
let master: GainNode | undefined
let enabled = true

export function setSoundEnabled(value: boolean): void {
  enabled = value
  if (context && master) master.gain.setValueAtTime(value ? 0.16 : 0, context.currentTime)
}

export function unlockSound(): void {
  if (!enabled || typeof window === 'undefined') return
  const Audio = window.AudioContext
    ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Audio) return

  try {
    if (!context || context.state === 'closed') {
      context = new Audio()
      master = context.createGain()
      master.gain.value = 0.16
      master.connect(context.destination)
    }
    if (context.state !== 'running') void context.resume().catch(() => {})
  } catch {
    // Audio initialization can be blocked by browser playback policy.
  }
}

export function playSound(cue: GameSound): void {
  if (!enabled || !context || !master || context.state !== 'running') return
  const startedAt = context.currentTime
  const { wave, notes } = cues[cue]
  for (const [frequency, offset, duration] of notes) {
    const start = startedAt + offset
    const oscillator = context.createOscillator()
    const envelope = context.createGain()
    oscillator.type = wave
    oscillator.frequency.value = frequency
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(0.48, start + 0.012)
    envelope.gain.exponentialRampToValueAtTime(0.001, start + duration)
    oscillator.connect(envelope)
    envelope.connect(master)
    oscillator.onended = () => {
      oscillator.disconnect()
      envelope.disconnect()
    }
    oscillator.start(start)
    oscillator.stop(start + duration)
  }
}
