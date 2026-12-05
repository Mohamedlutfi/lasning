import { describe, expect, it } from 'vitest'
import { buildExportDoc, docNumbers, docToPdf, docToSvg, docToXlsx, docTsv, exportFileName } from './exporters'

const doc = buildExportDoc({
  name: 'tors 3 dec 22:14',
  date: new Date(2026, 11, 3, 22, 14),
  entries: [
    { plate: 'ABC123', type: 'Bil', createdAt: new Date(2026, 11, 3, 22, 20).getTime(), color: '#4CC9F0' },
    { plate: 'SEGU4065098', type: 'Container', createdAt: new Date(2026, 11, 3, 22, 25).getTime() },
  ],
  fixed: ['Epoq 1'],
  sections: [{ kind: 'in', title: 'CHECKA IN', count: 1, rows: [{ main: 'ABC123', detail: 'Bil', box: true }] }],
})

describe('export', () => {
  it('numbers: ett per rad, fasta först', () => {
    expect(docNumbers(doc)).toBe('Epoq 1\nABC123\nSEGU4065098')
  })
  it('tsv har rubriker och tabbar', () => {
    const t = docTsv(doc)
    expect(t).toContain('Nummer\tTyp\tTid')
    expect(t).toContain('ABC123\tBil\t22:20')
    expect(t).toContain('CHECKA IN (1)')
  })
  it('filnamn är säkert', () => {
    expect(exportFileName(doc, 'pdf')).toBe('Låsning-2026-12-03-22-14-tors-3-dec-22-14.pdf')
  })
  it('svg escapar och innehåller numren', () => {
    const svg = docToSvg({ title: 'A & B', subtitle: '', sections: [{ title: 'S', headers: ['Nummer'], rows: [['<X>']] }] })
    expect(svg).toContain('A &amp; B')
    expect(svg).toContain('&lt;X&gt;')
    expect(svg.startsWith('<svg')).toBe(true)
  })
  it('pdf är giltig: header, xref-offset stämmer, flera sidor vid många rader', async () => {
    const many = { title: 'T', subtitle: 'Å', sections: [{ title: 'S', headers: ['Nummer', 'Typ'], rows: Array.from({ length: 80 }, (_, i) => [`ABC${100 + i}`, 'Bil']) }] }
    const raw = await docToPdf(many).text()
    expect(raw.startsWith('%PDF-1.4')).toBe(true)
    expect(raw.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(/\/Count ([2-9])/.test(raw)).toBe(true)
    const xref = Number(/startxref\n(\d+)/.exec(raw)![1])
    // blob.text() avkodar UTF-8; ASCII-delen räcker för offsetkontrollen
    expect(raw.slice(xref, xref + 4)).toBe('xref')
  })
  it('xlsx skapas som zip', async () => {
    const buf = new Uint8Array(await (await docToXlsx(doc)).arrayBuffer())
    expect([buf[0], buf[1]]).toEqual([0x50, 0x4b])
  })
})
