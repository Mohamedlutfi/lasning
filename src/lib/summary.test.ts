import { describe, expect, it } from 'vitest'
import { FIXED_VEHICLES } from '../config/fixedVehicles'
import { comparePlates } from './compare'
import { buildSections, buildSummaryText, compressRanges, formatStamp, type SummaryInput } from './summary'

const label = (c: string) => ({ bil: 'Bil', container: 'Container', trailer: 'Trailer' })[c] ?? c
const sc = (plate: string, category = 'trailer', id = plate) => ({ id, plate, category })

function input(over: Partial<SummaryInput> = {}): SummaryInput {
  const scanned = [sc('TCP769'), sc('FL4199'), sc('ZBP52B', 'bil'), sc('SEGU4065098', 'container')]
  return {
    date: new Date(2026, 11, 3, 21, 30),
    compare: comparePlates(scanned, ['TCP769', 'FL4I99', 'XYB91M', 'BMOU5965374']),
    hasPaper: true,
    checks: [],
    quick: [],
    vehicles: FIXED_VEHICLES,
    scannedCount: 42,
    paperCount: 40,
    categoryLabel: label,
    ...over,
  }
}

describe('compressRanges', () => {
  it('slår ihop löpande nummer', () => {
    expect(compressRanges([1, 2, 3, 4, 6])).toBe('1–4, 6')
    expect(compressRanges([1, 2])).toBe('1, 2')
    expect(compressRanges([1, 3, 5])).toBe('1, 3, 5')
    expect(compressRanges([6, 4, 5, 1])).toBe('1, 4–6')
    expect(compressRanges([])).toBe('')
  })
})

describe('buildSummaryText', () => {
  it('exempel enligt specen', () => {
    const quick: SummaryInput['quick'] = [
      ...[1, 2, 3, 4, 6].map((n) => ({ key: `epoq-${n}`, state: 'here' as const })),
      { key: 'epoq-5', state: 'absent' },
      { key: 'tip', state: 'here' },
    ]
    const text = buildSummaryText(input({ quick }))
    expect(text).toBe(
      [
        'LÅSNING 2026-12-03 21:30',
        '',
        'CHECKA IN (2):',
        '• SEGU4065098 (Container)',
        '• ZBP52B (Bil)',
        '',
        'CHECKA UT (2):',
        '• BMOU5965374',
        '• XYB91M',
        '',
        'KONTROLLERA (1):',
        '• Skannad FL4199 / Papper FL4I99',
        '',
        'SNABB:',
        '• Epoq 1–4, 6: på plats',
        '• Epoq 5: ej här',
        '• Tip-trailer: på plats',
        '',
        'Skannade: 42 | På papper: 40',
      ].join('\n'),
    )
  })

  it('avbockade rader kommer inte med i IN och UT, och antalet räknar bara det som är kvar', () => {
    const text = buildSummaryText(
      input({
        checks: [
          { action: 'in', plate: 'ZBP52B', done: true },
          { action: 'out', plate: 'XYB91M', done: true },
        ],
      }),
    )
    expect(text).toContain('CHECKA IN (1):\n• SEGU4065098 (Container)')
    expect(text).not.toContain('ZBP52B')
    expect(text).toContain('CHECKA UT (1):\n• BMOU5965374')
    expect(text).not.toContain('XYB91M')
  })

  it('ångrad bock (done false) kommer med igen', () => {
    expect(buildSummaryText(input({ checks: [{ action: 'in', plate: 'ZBP52B', done: false }] }))).toContain('ZBP52B (Bil)')
  })

  it('tomma sektioner hoppas över', () => {
    const t = buildSummaryText(input({ compare: comparePlates([sc('TCP769')], ['TCP769', 'XYB91M']) }))
    expect(t).not.toContain('CHECKA IN')
    expect(t).not.toContain('KONTROLLERA')
    expect(t).toContain('CHECKA UT (1):')
  })

  it('allt avbockat ger ett tydligt besked i stället för tom text', () => {
    const t = buildSummaryText(input({ compare: comparePlates([sc('TCP769')], ['TCP769']) }))
    expect(t).toContain('Inget att checka in eller ut.')
  })

  it('utan papperslista sägs det, och IN/UT utelämnas', () => {
    const t = buildSummaryText(input({ hasPaper: false, compare: comparePlates([sc('TCP769')], []) }))
    expect(t).toContain('Ingen papperslista inlagd')
    expect(t).not.toContain('CHECKA IN')
    expect(t).toContain('Skannade: 42 | På papper: 40')
  })

  it('omarkerade fordon skrivs som ej markerad', () => {
    const t = buildSummaryText(input({ quick: [{ key: 'epoq-1', state: 'here' }] }))
    expect(t).toContain('• Epoq 1: på plats')
    expect(t).toContain('• Epoq 2–6: ej markerad')
    expect(t).toContain('• Tip-trailer: ej markerad')
  })

  it('en annan lista med fasta fordon fungerar utan kodändring', () => {
    const vehicles = [
      { id: 'a', label: 'Alfa', group: 'Alfa' },
      { id: 'b', label: 'Beta 1', group: 'Beta', n: 1 },
      { id: 'c', label: 'Beta 2', group: 'Beta', n: 2 },
    ]
    const t = buildSummaryText(input({ vehicles, quick: [{ key: 'a', state: 'absent' }, { key: 'b', state: 'here' }, { key: 'c', state: 'here' }] }))
    expect(t).toContain('• Alfa: ej här')
    expect(t).toContain('• Beta 1, 2: på plats')
  })

  it('datum formateras med nollor', () => {
    expect(formatStamp(new Date(2026, 0, 5, 7, 4))).toBe('2026-01-05 07:04')
  })
})

describe('buildSections (utskrift)', () => {
  it('IN och UT får kryssrutor, KONTROLLERA och SNABB inte', () => {
    const s = buildSections(input())
    expect(s.find((x) => x.kind === 'in')!.rows.every((r) => r.box)).toBe(true)
    expect(s.find((x) => x.kind === 'out')!.rows.every((r) => r.box)).toBe(true)
    expect(s.find((x) => x.kind === 'check')!.rows.every((r) => !r.box)).toBe(true)
  })
})
