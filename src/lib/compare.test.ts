import { describe, expect, it } from 'vitest'
import { canonical, comparePlates, levenshtein, type ScannedItem } from './compare'

const sc = (...plates: string[]): ScannedItem[] => plates.map((p, i) => ({ id: `e${i}`, plate: p, category: 'trailer' }))
const plates = (items: ScannedItem[]) => items.map((i) => i.plate)

describe('comparePlates', () => {
  it('exempel ur specen', () => {
    const r = comparePlates(sc('TCP769', 'FL4199', 'ZBP52B'), ['TCP769', 'FL4I99', 'XYB91M'])
    expect(plates(r.in)).toEqual(['ZBP52B'])
    expect(r.out).toEqual(['XYB91M'])
    expect(r.check.map((c) => [c.scanned.plate, c.paper])).toEqual([['FL4199', 'FL4I99']])
    expect(plates(r.match)).toEqual(['TCP769'])
  })

  it('dubbletter i pappers-listan räknas bara en gång', () => {
    const r = comparePlates(sc('TCP769'), ['TCP769', 'TCP769', 'XYB91M', 'XYB91M', 'xyb 91m'])
    expect(plates(r.match)).toEqual(['TCP769'])
    expect(r.out).toEqual(['XYB91M'])
  })

  it('dubbletter bland skannade räknas bara en gång', () => {
    const r = comparePlates(sc('ABC123', 'ABC123', 'abc 123'), [])
    expect(plates(r.in)).toEqual(['ABC123'])
  })

  it('containernummer jämförs som vanliga nummer', () => {
    const r = comparePlates(sc('SEGU4065098', 'TCLU5157412'), ['SEGU4065098', 'BMOU5965374'])
    expect(plates(r.match)).toEqual(['SEGU4065098'])
    expect(plates(r.in)).toEqual(['TCLU5157412'])
    expect(r.out).toEqual(['BMOU5965374'])
  })

  it('normaliserar mellanslag och bindestreck (t.ex. EPOQ 1)', () => {
    const r = comparePlates(sc('EPOQ 1', 'ab-c 123'), ['EPOQ1', 'ABC123'])
    expect(r.match).toHaveLength(2)
    expect(r.in).toEqual([])
    expect(r.out).toEqual([])
  })

  it('förväxlingsbara tecken ger ett par att kontrollera', () => {
    for (const [a, b] of [['TCP769', 'TCP76O'], ['ABC105', 'ABCI05'], ['ABC158', 'ABCI5B'], ['ABC123', 'ABCl23']]) {
      const r = comparePlates(sc(a), [b])
      expect(r.check, `${a}/${b}`).toHaveLength(1)
      expect(r.in).toEqual([])
      expect(r.out).toEqual([])
    }
  })

  it('ett tecken fel (Levenshtein 1) ger ett par, två tecken fel gör det inte', () => {
    expect(comparePlates(sc('ABC123'), ['ABC124']).check).toHaveLength(1)
    expect(comparePlates(sc('ABC123'), ['ABC12']).check).toHaveLength(1) // saknat tecken
    const far = comparePlates(sc('ABC123'), ['ABX129'])
    expect(far.check).toEqual([])
    expect(plates(far.in)).toEqual(['ABC123'])
    expect(far.out).toEqual(['ABX129'])
  })

  it('ett par hamnar aldrig i både IN och UT', () => {
    const r = comparePlates(sc('FL4199'), ['FL4I99'])
    expect(r.check).toHaveLength(1)
    expect(r.in).toEqual([])
    expect(r.out).toEqual([])
  })

  it('OLIKA: ett avvisat par föreslås inte igen och blir IN + UT', () => {
    const r = comparePlates(sc('FL4199'), ['FL4I99'], [{ scanned: 'FL4199', paper: 'FL4I99' }])
    expect(r.check).toEqual([])
    expect(plates(r.in)).toEqual(['FL4199'])
    expect(r.out).toEqual(['FL4I99'])
  })

  it('ett nummer ingår i högst ett par (mest lika vinner)', () => {
    // Skannat ABC123 liknar både ABC123X-lösa varianter; ABC1Z3 (förväxling) är närmast
    const r = comparePlates(sc('ABC123', 'ABC12'), ['ABC1Z3'])
    expect(r.check).toHaveLength(1)
    expect(r.check[0].scanned.plate).toBe('ABC123')
    expect(plates(r.in)).toEqual(['ABC12'])
  })

  it('exakta träffar tas före par', () => {
    const r = comparePlates(sc('ABC123', 'ABC124'), ['ABC123'])
    expect(plates(r.match)).toEqual(['ABC123'])
    expect(plates(r.in)).toEqual(['ABC124']) // paret 'ABC124' ↔ 'ABC123' bildas inte: ABC123 är redan matchad
    expect(r.check).toEqual([])
  })

  it('tomma listor', () => {
    expect(comparePlates([], [])).toEqual({ in: [], out: [], check: [], match: [] })
    expect(comparePlates([], ['ABC123']).out).toEqual(['ABC123'])
    expect(plates(comparePlates(sc('ABC123'), []).in)).toEqual(['ABC123'])
  })
})

describe('hjälpfunktioner', () => {
  it('levenshtein', () => {
    expect(levenshtein('ABC', 'ABC')).toBe(0)
    expect(levenshtein('ABC', 'ABD')).toBe(1)
    expect(levenshtein('ABC', 'AC')).toBe(1)
    expect(levenshtein('KITTEN', 'SITTING')).toBe(3)
  })
  it('canonical slår ihop förväxlingsbara tecken', () => {
    expect(canonical('TCP76O')).toBe(canonical('TCP760'))
    expect(canonical('FL4I99')).toBe(canonical('FL4199'))
    expect(canonical('ZBP52B')).toBe('2' + '8' + 'P' + '52' + '8')
  })
})
