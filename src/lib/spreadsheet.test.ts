import * as XLSX from 'xlsx'
import { describe, expect, it } from 'vitest'
import { readSpreadsheet } from './spreadsheet'

const rows = [
  ['Datum', 'Regnr', 'Transportör'],
  ['2026-12-03', 'TCP769', 'Bring'],
  ['2026-12-03', 'FL 4199', 'DSV'],
  ['2026-12-03', 'SEGU4065098', 'Maersk'],
  ['2026-12-03', 'ZBP52B', ''],
]
const expected = ['TCP769', 'FL4199', 'SEGU4065098', 'ZBP52B']

function book(bookType: XLSX.BookType) {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Incheckade')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Anteckning'], ['TCP769 flyttad']]), 'Noter')
  return XLSX.write(wb, { type: 'array', bookType }) as ArrayBuffer
}

describe('readSpreadsheet', () => {
  it.each(['xlsx', 'biff8'] as const)('läser %s och använder regnr-kolumnen', async (t) => {
    const r = await readSpreadsheet(book(t))
    expect(r.mode).toBe('column')
    expect(r.column).toBe('Regnr')
    expect(r.plates).toEqual(expected)
  })

  it('läser csv med komma och med semikolon', async () => {
    const enc = (sep: string) => new TextEncoder().encode(rows.map((r) => r.join(sep)).join('\n')).buffer as ArrayBuffer
    for (const sep of [',', ';']) {
      const r = await readSpreadsheet(enc(sep))
      expect(r.plates, `sep ${sep}`).toEqual(expected)
    }
  })

  it('söker i alla celler när ingen kolumn är tydlig', async () => {
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Rapport'], ['Står kvar: TCP769, FL4199'], ['XYB91M']]), 'Fri')
    const r = await readSpreadsheet(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer)
    expect(r.mode).toBe('all-cells')
    expect(r.plates.sort()).toEqual(['FL4199', 'TCP769', 'XYB91M'])
  })
})
