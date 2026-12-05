import { describe, expect, it } from 'vitest'
import {
  containerCheckDigit,
  correctSwedish,
  isSwedishPlate,
  isValidContainer,
  normalize,
  findContainers,
  resolvePlate,
} from './plates'

describe('normalize', () => {
  it('gör versaler och tar bort mellanslag och bindestreck', () => {
    expect(normalize('abc 123')).toBe('ABC123')
    expect(normalize('ab-c1 2-3')).toBe('ABC123')
    expect(normalize(' tuu66h\n')).toBe('TUU66H')
  })
})

describe('svenska skyltar', () => {
  it.each(['TCP769', 'TUU66H', 'XYB91M', 'YEU061', 'HLJ57W', 'ABC123', 'ABC12D'])('%s är giltig', (p) => {
    expect(isSwedishPlate(p)).toBe(true)
    expect(resolvePlate(p)).toEqual({ value: p, kind: 'plate', corrected: false })
  })

  it('rättar bokstavsposition (0→O, 8→B, 5→S, 2→Z)', () => {
    expect(resolvePlate('T0P769')?.value).toBe('TOP769')
    expect(resolvePlate('A8C123')?.value).toBe('ABC123')
    expect(resolvePlate('5BC123')?.value).toBe('SBC123')
    expect(resolvePlate('A2C123')?.value).toBe('AZC123')
  })

  it('rättar sifferposition (O→0, I→1, S→5, B→8, Z→2)', () => {
    expect(resolvePlate('TCP7O9')?.value).toBe('TCP709')
    expect(resolvePlate('ABCI23')?.value).toBe('ABC123')
    expect(resolvePlate('ABC1S3')?.value).toBe('ABC153')
    expect(resolvePlate('ABC1B3')?.value).toBe('ABC183')
    expect(resolvePlate('ABC1Z3')?.value).toBe('ABC123')
  })

  it('markerar rättade nummer', () => {
    expect(resolvePlate('T0P769')?.corrected).toBe(true)
  })

  it('rättar bara om strängen inte redan är giltig', () => {
    // Redan giltigt: får inte röras även om tecknen "skulle kunna" rättas.
    for (const p of ['TUU66H', 'YEU061', 'HLJ57W', 'XYB91M']) {
      expect(correctSwedish(p)).toBeNull()
      expect(resolvePlate(p)?.value).toBe(p)
    }
    expect(resolvePlate('ABC12O')?.value).toBe('ABC12O') // sista positionen får vara bokstav
  })

  it('rättar inte om det inte går att få ett giltigt nummer', () => {
    expect(correctSwedish('A4C123')).toBeNull() // 4 har ingen bokstavsmappning
    expect(correctSwedish('ABC1X3')).toBeNull() // X har ingen sifferbokstavsmappning
  })
})

describe('utländska skyltar rättas INTE', () => {
  it.each(['FL4199', 'BH7747', 'TR8647', '494YNM', 'ROS89'])('%s behålls oförändrad', (p) => {
    const r = resolvePlate(p)
    expect(r).toEqual({ value: p, kind: 'plate', corrected: false })
  })

  it('TR8647 blir inte TRB647', () => {
    expect(resolvePlate('TR8647')?.value).toBe('TR8647')
    expect(resolvePlate('tr-8647')?.value).toBe('TR8647')
  })
})

describe('containrar (ISO 6346)', () => {
  const valid = ['SEGU4065098', 'SEGU5986306', 'TCLU5157412', 'BMOU5965374']

  it.each(valid)('%s har stämmande kontrollsiffra', (c) => {
    expect(isValidContainer(c)).toBe(true)
    expect(containerCheckDigit(c.slice(0, 10))).toBe(Number(c[10]))
    expect(resolvePlate(c)).toEqual({ value: c, kind: 'container', corrected: false })
  })

  it('normaliserar mellanslag i containernummer', () => {
    expect(resolvePlate('SEGU 406509 8')?.value).toBe('SEGU4065098')
  })

  it.each(['SEGU4065099', 'SEGU4065090', 'TCLU5157413'])('%s har fel kontrollsiffra och avvisas', (c) => {
    expect(isValidContainer(c)).toBe(false)
    expect(resolvePlate(c)).toBeNull()
    expect(resolvePlate(c, { strict: false })).toBeNull()
  })

  it('kräver U/J/Z som fjärde bokstav', () => {
    expect(isValidContainer('SEGA4065098')).toBe(false)
  })

  it('rättar OCR-fel bara om kontrollsiffran då stämmer', () => {
    expect(resolvePlate('SEGU4O65098')?.value).toBe('SEGU4065098')
    expect(resolvePlate('SEGU4O65097')).toBeNull()
  })
})

describe('testdata från en riktig låsning', () => {
  const all = 'TCP769 TUU66H XYB91M FL4199 YEU061 BH7747 494YNM HLJ57W ROS89 SEGU4065098 SEGU5986306 TCLU5157412 BMOU5965374'
  it('alla blir oförändrade och rätt typ', () => {
    for (const p of all.split(' ')) {
      const r = resolvePlate(p)
      expect(r?.value).toBe(p)
      expect(r?.kind).toBe(p.length === 11 ? 'container' : 'plate')
    }
  })
})

describe('strikt vs. tillåtande', () => {
  it('avvisar OCR-skräp i strikt läge', () => {
    expect(resolvePlate('AB')).toBeNull()
    expect(resolvePlate('ABCDEF')).toBeNull() // bara bokstäver
    expect(resolvePlate('123456')).toBeNull() // bara siffror
    expect(resolvePlate('ABC12345678')).toBeNull() // för långt
    expect(resolvePlate('')).toBeNull()
  })
  it('godtar kortare/ovanliga nummer manuellt', () => {
    expect(resolvePlate('AB1', { strict: false })?.value).toBe('AB1')
    expect(resolvePlate('ABCDEF', { strict: false })?.value).toBe('ABCDEF')
  })
})

describe('EU-fältet (kameraläge)', () => {
  it('tar bort S/I från blå EU-fältet före svenskt nummer', () => {
    expect(resolvePlate('S ABC123', { stripBand: true })?.value).toBe('ABC123')
    expect(resolvePlate('ISTCP769', { stripBand: true })?.value).toBe('TCP769')
    expect(resolvePlate('1SXYB91M', { stripBand: true })?.value).toBe('XYB91M')
  })
  it('rör aldrig utländska nummer eller svenska utan fält', () => {
    expect(resolvePlate('SA12345', { stripBand: true })?.value).toBe('SA12345')
    expect(resolvePlate('TUU66H', { stripBand: true })?.value).toBe('TUU66H')
    expect(resolvePlate('ROS89', { stripBand: true })?.value).toBe('ROS89')
    expect(resolvePlate('SABC123')?.value).toBe('SABC123') // utan stripBand orört
  })
})

describe('inskjutet I (kameraläge)', () => {
  it('tar bort ett ensamt I om resten blir ett svenskt nummer', () => {
    expect(resolvePlate('XYB91IM', { stripBand: true })?.value).toBe('XYB91M')
    expect(resolvePlate('HLJIS7W', { stripBand: true })?.value).toBe('HLJ57W') // I bort + S→5
    expect(resolvePlate('TCPI769', { stripBand: true })?.value).toBe('TCP769')
  })
  it('rör inte andra 7-teckens nummer', () => {
    expect(resolvePlate('ABC1234', { stripBand: true })?.value).toBe('ABC1234') // t.ex. tyskt – '1' tas aldrig bort
    expect(resolvePlate('AB12345', { stripBand: true })?.value).toBe('AB12345')
    expect(resolvePlate('XYB91IM')?.value).toBe('XYB91IM') // utan stripBand orört
  })
})

describe('findContainers (fri text)', () => {
  it('hittar nummer uppdelade med mellanslag och radbrytningar', () => {
    expect(findContainers('SEGU 406509 8')[0]?.value).toBe('SEGU4065098')
    expect(findContainers('TCLU\n515741\n2\n22G1')[0]?.value).toBe('TCLU5157412')
    expect(findContainers('xx BMOU 596537-4 yy')[0]?.value).toBe('BMOU5965374')
  })
  it('kräver stämmande kontrollsiffra', () => {
    expect(findContainers('SEGU 406509 9')).toEqual([])
    expect(findContainers('HELLO WORLD 12345')).toEqual([])
  })
  it('hittar flera nummer och föredrar exakta framför rättade', () => {
    const r = findContainers('SEGU4O65098 SEGU5986306')
    expect(r.map((x) => x.value)).toEqual(['SEGU5986306', 'SEGU4065098'])
    expect(r[1].corrected).toBe(true)
  })
})

describe('stående containernummer', () => {
  it('hittar nummer där tecknen står under varandra, ett per rad', () => {
    expect(findContainers('S\nE\nG\nU\n4\n0\n6\n5\n0\n9\n8').map((r) => r.value)).toEqual(['SEGU4065098'])
  })
  it('hittar nummer med ägarkod ovanför och siffror under, med brus emellan', () => {
    expect(findContainers('SEGU\n406 509\n8 22G1').map((r) => r.value)[0]).toBe('SEGU4065098')
  })
})
