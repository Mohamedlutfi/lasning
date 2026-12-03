/**
 * Autoläget: ett nummer räknas som "bekräftat" när samma (tolkade) värde lästs
 * `confirmCount` gånger i rad. Efter en bekräftelse ignoreras samma värde i
 * `cooldownMs` – det gäller även för "Finns redan" så att en telefon som hålls
 * mot en redan inlagd skylt inte spammar feedback.
 *
 * Tomma avläsningar (null) bryter inte raden, men en rad som är äldre än
 * `maxGapMs` räknas inte. Ett annat giltigt värde startar om raden.
 */
export interface TrackerOptions {
  confirmCount?: number
  cooldownMs?: number
  maxGapMs?: number
}

export class ScanTracker {
  private readonly confirmCount: number
  private readonly cooldownMs: number
  private readonly maxGapMs: number
  private candidate: string | null = null
  private count = 0
  private lastHit = 0
  private cooldownUntil = new Map<string, number>()

  constructor(opts: TrackerOptions = {}) {
    this.confirmCount = opts.confirmCount ?? 2
    this.cooldownMs = opts.cooldownMs ?? 8000
    this.maxGapMs = opts.maxGapMs ?? 1500
  }

  /** Matar in en avläsning. Returnerar värdet om det just blev bekräftat, annars null. */
  feed(value: string | null, now: number): string | null {
    if (value === null) {
      if (this.candidate !== null && now - this.lastHit > this.maxGapMs) this.reset()
      return null
    }

    if ((this.cooldownUntil.get(value) ?? 0) > now) {
      // Fortfarande i cooldown: håll raden nollställd så att den inte hinner "fyllas" under tiden.
      this.reset()
      return null
    }

    if (value === this.candidate && now - this.lastHit <= this.maxGapMs) {
      this.count++
    } else {
      this.candidate = value
      this.count = 1
    }
    this.lastHit = now

    if (this.count >= this.confirmCount) {
      this.markHandled(value, now)
      return value
    }
    return null
  }

  /** True om värdet inte är i cooldown (används av AI-vägen, som inte behöver två avläsningar). */
  ready(value: string, now: number): boolean {
    return (this.cooldownUntil.get(value) ?? 0) <= now
  }

  /** Startar cooldown för ett värde (t.ex. efter manuell tillägg). */
  markHandled(value: string, now: number) {
    this.cooldownUntil.set(value, now + this.cooldownMs)
    this.reset()
  }

  reset() {
    this.candidate = null
    this.count = 0
  }
}
