import { describe, expect, it } from 'vitest'
import { ScanTracker } from './tracker'

describe('ScanTracker', () => {
  it('bekräftar efter två avläsningar i rad', () => {
    const t = new ScanTracker()
    expect(t.feed('ABC123', 0)).toBeNull()
    expect(t.feed('ABC123', 400)).toBe('ABC123')
  })

  it('ett annat värde nollställer raden', () => {
    const t = new ScanTracker()
    t.feed('ABC123', 0)
    expect(t.feed('XYZ789', 400)).toBeNull()
    expect(t.feed('ABC123', 800)).toBeNull()
    expect(t.feed('ABC123', 1200)).toBe('ABC123')
  })

  it('tomma avläsningar bryter inte raden, men gamla rader förfaller', () => {
    const t = new ScanTracker()
    t.feed('ABC123', 0)
    expect(t.feed(null, 400)).toBeNull()
    expect(t.feed('ABC123', 800)).toBe('ABC123')

    const t2 = new ScanTracker()
    t2.feed('ABC123', 0)
    t2.feed(null, 2000) // gap > 1500 ms -> raden slut
    expect(t2.feed('ABC123', 2400)).toBeNull()
  })

  it('samma nummer bekräftas inte igen inom 8 sekunder', () => {
    const t = new ScanTracker()
    t.feed('ABC123', 0)
    expect(t.feed('ABC123', 400)).toBe('ABC123')
    for (let now = 800; now < 8400; now += 400) {
      expect(t.feed('ABC123', now)).toBeNull()
    }
  })

  it('kan bekräftas igen efter cooldown (t.ex. för "Finns redan"-besked)', () => {
    const t = new ScanTracker()
    t.feed('ABC123', 0)
    t.feed('ABC123', 400) // bekräftad vid 400, cooldown till 8400
    expect(t.feed('ABC123', 8400)).toBeNull()
    expect(t.feed('ABC123', 8800)).toBe('ABC123')
  })

  it('cooldown för ett nummer påverkar inte andra', () => {
    const t = new ScanTracker()
    t.feed('ABC123', 0)
    t.feed('ABC123', 400)
    t.feed('XYZ789', 800)
    expect(t.feed('XYZ789', 1200)).toBe('XYZ789')
  })

  it('markHandled startar cooldown (manuell tillägg)', () => {
    const t = new ScanTracker()
    t.markHandled('ABC123', 0)
    t.feed('ABC123', 400)
    expect(t.feed('ABC123', 800)).toBeNull()
  })

  it('ready() är false under cooldown och true efteråt', () => {
    const t = new ScanTracker()
    expect(t.ready('ABC123', 0)).toBe(true)
    t.markHandled('ABC123', 0)
    expect(t.ready('ABC123', 7999)).toBe(false)
    expect(t.ready('ABC123', 8000)).toBe(true)
    expect(t.ready('XYZ789', 100)).toBe(true)
  })
})
