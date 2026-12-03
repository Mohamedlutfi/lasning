import { describe, expect, it } from 'vitest'
import type { OcrWord } from './ocr'
import { extractTrailerColumn, type BandLines } from './paperColumn'

const w = (text: string, x0: number, y0 = 0): OcrWord => ({ text, x0, x1: x0 + text.length * 22, y0, y1: y0 + 30 })

/** Bygger en rad som webbtools: datum, tid, id, trailernummer, val. Trailerno-kolumnen börjar vid x=2200. */
function row(y: number, plate: string, id: number, drift = 0): OcrWord[] {
  return [w('20261128', 100, y), w('005602', 480, y), w('20261128', 900, y), w('171350', 1300, y), w(String(id), 1900 + drift, y), w(plate, 2200 + drift, y), w('JA', 3400, y)]
}
const header = (): OcrWord[] => [w('REGISTRERAD', 100), w('UPPDATERAD', 900), w('ANKOMMED', 1900), w('TRAILERNO', 2200), w('VAL', 3400)]
const text = (lines: OcrWord[][]) => lines.map((l) => l.map((x) => x.text).join(' ')).join('\n')

function band(lines: OcrWord[][]): BandLines {
  return { lines, text: text(lines) }
}

describe('extractTrailerColumn', () => {
  it('läser bara kolumnen under rubriken Trailerno', () => {
    const lines = [header(), row(100, 'XSD42M', 429921), row(160, 'TAC57K', 429926), row(220, 'YJC367', 429927), row(280, 'BMOU4490696', 429929)]
    const r = extractTrailerColumn([band(lines)])
    expect(r.mode).toBe('column')
    expect(r.plates.sort()).toEqual(['BMOU4490696', 'TAC57K', 'XSD42M', 'YJC367'])
  })

  it('ignorerar skräp i andra kolumner som annars ser ut som nummer', () => {
    // "ID7K" i id-kolumnen och "KLM123" i valkolumnen står utanför Trailerno
    const lines = [header(), row(100, 'XSD42M', 1), row(160, 'TAC57K', 2), row(220, 'YJC367', 3)]
    lines[1].push(w('KLM123', 3000, 100))
    lines[2].push(w('ABC987', 600, 160))
    const r = extractTrailerColumn([band(lines)])
    expect(r.mode).toBe('column')
    expect(r.plates).not.toContain('KLM123')
    expect(r.plates).not.toContain('ABC987')
    expect(r.plates.sort()).toEqual(['TAC57K', 'XSD42M', 'YJC367'])
  })

  it('rubriken behövs bara i ett band; övriga band följer kolumnen', () => {
    const b1 = band([header(), row(100, 'XSD42M', 1), row(160, 'TAC57K', 2)])
    const b2 = band([row(100, 'YJC367', 3), row(160, 'WLR384', 4), row(220, 'UXP794', 5)])
    const r = extractTrailerColumn([b1, b2])
    expect(r.plates.sort()).toEqual(['TAC57K', 'UXP794', 'WLR384', 'XSD42M', 'YJC367'])
  })

  it('följer med när fotot är skevt och kolumnen driver i sidled', () => {
    const b1 = band([header(), row(100, 'XSD42M', 1), row(160, 'TAC57K', 2), row(220, 'YJC367', 3)])
    const b2 = band([row(100, 'WLR384', 4, 120), row(160, 'UXP794', 5, 120), row(220, 'ZBP52B', 6, 120)])
    const b3 = band([row(100, 'FL4199', 7, 240), row(160, 'BH7747', 8, 240), row(220, 'ROS89', 9, 240)])
    const r = extractTrailerColumn([b1, b2, b3])
    expect(r.mode).toBe('column')
    expect(r.plates.sort()).toEqual(['BH7747', 'FL4199', 'ROS89', 'TAC57K', 'UXP794', 'WLR384', 'XSD42M', 'YJC367', 'ZBP52B'])
  })

  it('utan rubrik läses hela sidan', () => {
    const lines = [row(100, 'XSD42M', 1), row(160, 'TAC57K', 2)]
    const r = extractTrailerColumn([band(lines)])
    expect(r.mode).toBe('page')
    expect(r.headers).toBe(0)
    expect(r.plates.sort()).toEqual(['TAC57K', 'XSD42M'])
  })

  it('felläst rubrik som ger nästan tom kolumn faller tillbaka på hela sidan', () => {
    // Rubriken står där ingen text finns, så kolumnen blir tom
    const lines = [[w('TRAILERNO', 100)], row(100, 'XSD42M', 1), row(160, 'TAC57K', 2), row(220, 'YJC367', 3), row(280, 'WLR384', 4)]
    const r = extractTrailerColumn([band(lines)])
    expect(r.mode).toBe('page')
    expect(r.plates.length).toBeGreaterThanOrEqual(4)
  })

  it('sifferkoder i kolumnen blir inga nummer', () => {
    const lines = [header(), row(100, '005602', 1), row(160, 'TAC57K', 2), row(220, 'YJC367', 3), row(280, 'WLR384', 4)]
    expect(extractTrailerColumn([band(lines)]).plates.sort()).toEqual(['TAC57K', 'WLR384', 'YJC367'])
  })
})
