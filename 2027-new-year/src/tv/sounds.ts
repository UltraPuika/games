/** Synthesised cues, so the show needs no audio files. */
export type Cue = 'intro' | 'start' | 'lock' | 'tick' | 'timeup' | 'reveal' | 'good' | 'bad' | 'stage' | 'fanfare'

// [frequency Hz, start s, duration s]
const CUES: Record<Cue, { wave: OscillatorType; notes: [number, number, number][] }> = {
  intro: { wave: 'triangle', notes: [[262, 0, 0.18], [330, 0.15, 0.18], [392, 0.3, 0.18], [523, 0.45, 0.5]] },
  start: { wave: 'triangle', notes: [[440, 0, 0.12], [660, 0.12, 0.25]] },
  lock: { wave: 'sine', notes: [[880, 0, 0.08], [1320, 0.06, 0.1]] },
  tick: { wave: 'square', notes: [[1000, 0, 0.05]] },
  timeup: { wave: 'sawtooth', notes: [[220, 0, 0.25], [165, 0.25, 0.45]] },
  reveal: { wave: 'triangle', notes: [[392, 0, 0.5], [494, 0, 0.5], [587, 0, 0.5], [784, 0.12, 0.6]] },
  good: { wave: 'sine', notes: [[660, 0, 0.1], [880, 0.1, 0.1], [1175, 0.2, 0.3]] },
  bad: { wave: 'sawtooth', notes: [[196, 0, 0.2], [147, 0.18, 0.4]] },
  stage: { wave: 'sine', notes: [[300, 0, 0.08], [450, 0.07, 0.08], [600, 0.14, 0.15]] },
  fanfare: {
    wave: 'triangle',
    notes: [[523, 0, 0.16], [523, 0.18, 0.16], [523, 0.36, 0.16], [698, 0.54, 0.45], [659, 1.02, 0.16], [698, 1.2, 0.16], [880, 1.38, 1.1], [698, 1.38, 1.1], [523, 1.38, 1.1]],
  },
}

let context: AudioContext | null = null
const settings = { muted: false, volume: 0.6 }

export const setSound = (muted: boolean, volume: number) => Object.assign(settings, { muted, volume })

/** Browsers only allow audio after a click or key press in this window. */
export const unlockSound = () => {
  context ??= new AudioContext()
  void context.resume()
}

export const play = (cue: Cue) => {
  if (!context || settings.muted || settings.volume <= 0) return
  const { wave, notes } = CUES[cue]
  for (const [frequency, start, duration] of notes) {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const at = context.currentTime + start
    oscillator.type = wave
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(settings.volume * 0.25, at + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.001, at + duration)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(at)
    oscillator.stop(at + duration + 0.05)
  }
}
