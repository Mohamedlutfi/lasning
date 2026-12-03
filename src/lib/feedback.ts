/** Ljud och vibration. Måste fungera utan varandra (iPhone saknar vibration). */

let ctx: AudioContext | null = null

/** Anropas från en tryckning (iOS kräver det) så att ljud fungerar senare. */
export function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext
    if (!AC) return
    ctx ??= new AC()
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    /* inget ljud */
  }
}

function tone(freq: number, at: number, dur: number, type: OscillatorType, gain: number) {
  if (!ctx) return
  const t0 = ctx.currentTime + at
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = type
  osc.frequency.value = freq
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  osc.connect(g).connect(ctx.destination)
  osc.start(t0)
  osc.stop(t0 + dur + 0.02)
}

function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    /* ignorera */
  }
}

/** Nytt nummer inlagt: stigande dubbelton + en kort vibration. */
export function feedbackAdded() {
  vibrate(80)
  tone(880, 0, 0.09, 'square', 0.22)
  tone(1320, 0.1, 0.16, 'square', 0.22)
}

/** Fanns redan: låg dubbelton + dubbel vibration. */
export function feedbackDuplicate() {
  vibrate([50, 70, 50])
  tone(260, 0, 0.12, 'sawtooth', 0.2)
  tone(260, 0.17, 0.12, 'sawtooth', 0.2)
}

export function feedbackTap() {
  vibrate(20)
}
