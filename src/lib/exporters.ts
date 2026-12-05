import type { SummarySection } from './summary'
import { formatStamp } from './summary'

/**
 * Exportformat för en låsning: text, Excel (.xlsx), PDF och SVG.
 * Allt görs i webbläsaren utan server. PDF skrivs för hand (standardtypsnitt, inga beroenden),
 * Excel använder SheetJS som laddas först när man exporterar.
 */

export interface ExportSection {
  title: string
  headers: string[]
  rows: string[][]
  /** Färg per rad (valfri), används som markering i SVG. */
  colors?: string[]
}

export interface ExportDoc {
  title: string
  subtitle: string
  sections: ExportSection[]
}

export interface ExportListEntry {
  plate: string
  /** Visningsnamn, t.ex. "Trailer". */
  type: string
  createdAt: number
  color?: string
}

/** Samlar skannade nummer (och fasta fordon) samt jämförelsen i ett dokument. */
export function buildExportDoc(opts: {
  name: string
  date: Date
  entries: ExportListEntry[]
  fixed: string[]
  sections: SummarySection[]
}): ExportDoc {
  const sections: ExportSection[] = []
  const pad = (n: number) => String(n).padStart(2, '0')
  const time = (ts: number) => `${pad(new Date(ts).getHours())}:${pad(new Date(ts).getMinutes())}`
  const scanned = [
    ...opts.fixed.map((f) => ({ row: [f, 'Fast', ''], color: '#138a52' })),
    ...opts.entries.map((e) => ({ row: [e.plate, e.type, time(e.createdAt)], color: e.color ?? '#64748b' })),
  ]
  if (scanned.length) {
    sections.push({ title: `Skannade (${scanned.length})`, headers: ['Nummer', 'Typ', 'Tid'], rows: scanned.map((s) => s.row), colors: scanned.map((s) => s.color) })
  }
  for (const s of opts.sections) {
    if (s.kind === 'note') continue
    const title = s.count !== undefined ? `${s.title} (${s.count})` : s.title
    if (s.kind === 'in' || s.kind === 'out') sections.push({ title, headers: ['Nummer', 'Typ'], rows: s.rows.map((r) => [r.main, r.detail ?? '']) })
    else sections.push({ title, headers: [s.kind === 'check' ? 'Kontrollera' : 'Status'], rows: s.rows.map((r) => [r.main]) })
  }
  return { title: `Låsning ${formatStamp(opts.date)}`, subtitle: opts.name, sections }
}

/** Bara numren i "Skannade", ett per rad. Det man vill klistra in i webbtools. */
export function docNumbers(doc: ExportDoc): string {
  const s = doc.sections.find((x) => x.title.startsWith('Skannade')) ?? doc.sections[0]
  return s ? s.rows.map((r) => r[0]).join('\n') : ''
}

/** Allt som tabbseparerad text (klistras in i Excel eller Sheets som celler). */
export function docTsv(doc: ExportDoc): string {
  const out: string[] = [doc.title]
  for (const s of doc.sections) {
    out.push('', s.title, s.headers.join('\t'), ...s.rows.map((r) => r.join('\t')))
  }
  return out.join('\n')
}

export function exportFileName(doc: ExportDoc, ext: string): string {
  const base = `${doc.title} ${doc.subtitle}`.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'lasning'
  return `${base}.${ext}`
}

// --- Excel ------------------------------------------------------------------------------------

export async function docToXlsx(doc: ExportDoc): Promise<Blob> {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  const used = new Set<string>()
  const sheets = doc.sections.length ? doc.sections : [{ title: 'Tom', headers: ['Nummer'], rows: [] as string[][] }]
  for (const s of sheets) {
    let name = s.title.replace(/\s*\(\d+\)$/, '').replace(/[:\\/?*[\]]/g, ' ').slice(0, 31) || 'Blad'
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${name.slice(0, 28)} ${i}`
    used.add(name.toLowerCase())
    const ws = XLSX.utils.aoa_to_sheet([s.headers, ...s.rows])
    ws['!cols'] = s.headers.map((_, c) => ({ wch: Math.max(10, ...s.rows.map((r) => (r[c] ?? '').length + 2), s.headers[c].length + 2) }))
    XLSX.utils.book_append_sheet(wb, ws, name)
  }
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

// --- SVG --------------------------------------------------------------------------------------

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** En ren, ljus lista som bild (A4-bredd). Går att öppna i webbläsare, Figma, Illustrator och att skriva ut. */
export function docToSvg(doc: ExportDoc): string {
  const W = 794
  const M = 48
  const ROW = 34
  const colX = [M + 16, M + 270, M + 450]
  let y = M + 26
  const parts: string[] = []
  parts.push(`<text x="${M}" y="${y}" font-size="26" font-weight="800" fill="#0f172a">${esc(doc.title)}</text>`)
  y += 22
  if (doc.subtitle) {
    parts.push(`<text x="${M}" y="${y}" font-size="14" fill="#5b6779">${esc(doc.subtitle)}</text>`)
    y += 10
  }
  for (const s of doc.sections) {
    y += 38
    parts.push(`<text x="${M}" y="${y}" font-size="17" font-weight="800" fill="#0f172a">${esc(s.title)}</text>`)
    y += 10
    parts.push(`<rect x="${M}" y="${y}" width="${W - M * 2}" height="28" rx="6" fill="#eaeef5"/>`)
    s.headers.forEach((h, c) => parts.push(`<text x="${colX[c]}" y="${y + 19}" font-size="12" font-weight="700" fill="#5b6779">${esc(h.toUpperCase())}</text>`))
    y += 28
    s.rows.forEach((r, i) => {
      const color = s.colors?.[i]
      if (color) parts.push(`<rect x="${M}" y="${y + 6}" width="4" height="${ROW - 12}" rx="2" fill="${esc(color)}"/>`)
      r.forEach((cell, c) =>
        parts.push(
          c === 0
            ? `<text x="${colX[c]}" y="${y + 23}" font-size="19" font-weight="700" font-family="JetBrains Mono, ui-monospace, Menlo, monospace" fill="#0f172a">${esc(cell)}</text>`
            : `<text x="${colX[c]}" y="${y + 22}" font-size="14" fill="#334155">${esc(cell)}</text>`,
        ),
      )
      y += ROW
      parts.push(`<line x1="${M}" y1="${y}" x2="${W - M}" y2="${y}" stroke="#d9dfea"/>`)
    })
  }
  y += 40
  parts.push(`<text x="${M}" y="${y}" font-size="11" fill="#94a0b3">Skapad i Låsning · ${esc(formatStamp(new Date()))}</text>`)
  const H = y + M - 20
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"><rect width="${W}" height="${H}" fill="#ffffff"/>${parts.join('')}</svg>`
}

// --- PDF --------------------------------------------------------------------------------------

/** Latin-1 (räcker för åäö och svenska tecken). Övriga tecken blir "?". */
const latin1 = (t: string) => t.replace(/[^\x20-\x7e\xa0-\xff]/g, '?').replace(/[\\()]/g, (c) => `\\${c}`)

/** Skriver ett enkelt PDF-dokument (A4, flera sidor) med standardtypsnitten Helvetica och Courier. */
export function docToPdf(doc: ExportDoc): Blob {
  const PW = 595
  const PH = 842
  const M = 48
  const colX = [M + 12, M + 210, M + 340]
  type Op = string
  const pages: Op[][] = [[]]
  let y = PH - M
  const cur = () => pages[pages.length - 1]
  const text = (x: number, yy: number, size: number, font: 'F1' | 'F2' | 'F3', s: string, gray = 0.06) =>
    cur().push(`BT /${font} ${size} Tf ${gray} g ${x.toFixed(1)} ${yy.toFixed(1)} Td (${latin1(s)}) Tj ET`)
  const rect = (x: number, yy: number, w: number, h: number, g: number) => cur().push(`${g} g ${x} ${yy} ${w} ${h} re f`)
  const need = (h: number) => {
    if (y - h < M + 20) {
      pages.push([])
      y = PH - M
    }
  }

  text(M, y - 18, 20, 'F2', doc.title)
  y -= 26
  if (doc.subtitle) {
    text(M, y - 12, 11, 'F1', doc.subtitle, 0.4)
    y -= 14
  }
  for (const s of doc.sections) {
    need(90)
    y -= 30
    text(M, y, 13, 'F2', s.title)
    y -= 10
    rect(M, y - 20, PW - M * 2, 20, 0.93)
    s.headers.forEach((h, c) => text(colX[c], y - 14, 8, 'F2', h.toUpperCase(), 0.4))
    y -= 20
    for (const r of s.rows) {
      if (y - 24 < M + 20) {
        pages.push([])
        y = PH - M
        text(M, y - 12, 9, 'F1', `${doc.title} · ${s.title}`, 0.4)
        y -= 24
      }
      r.forEach((cell, c) => (c === 0 ? text(colX[c], y - 16, 13, 'F3', cell) : text(colX[c], y - 15, 10, 'F1', cell, 0.25)))
      y -= 24
      cur().push(`0.85 G 0.5 w ${M} ${y} m ${PW - M} ${y} l S`)
    }
  }
  pages.forEach((ops, i) => {
    ops.push(`BT /F1 8 Tf 0.55 g ${M} ${M - 14} Td (${latin1(`Låsning · sida ${i + 1} av ${pages.length}`)}) Tj ET`)
  })

  // Objekt: 1 katalog, 2 sidträd, 3-5 typsnitt, sedan (sida, innehåll) per sida.
  const objs: string[] = []
  const kids = pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objs[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  objs[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>'
  pages.forEach((ops, i) => {
    const content = ops.join('\n')
    objs[6 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${7 + i * 2} 0 R >>`
    objs[7 + i * 2] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
  })

  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = out.length
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`
  }
  const xref = out.length
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`
  for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`

  const bytes = new Uint8Array(out.length)
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff
  return new Blob([bytes], { type: 'application/pdf' })
}

// --- Spara och dela filer ---------------------------------------------------------------------

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** Delar en fil via telefonens delningsblad. Returnerar false om det inte går (då sparas filen i stället). */
export async function shareFile(blob: Blob, name: string, title: string): Promise<'shared' | 'cancelled' | 'unsupported'> {
  const nav = typeof navigator === 'undefined' ? undefined : navigator
  const file = new File([blob], name, { type: blob.type })
  if (!nav?.share || !nav.canShare?.({ files: [file] })) return 'unsupported'
  try {
    await nav.share({ files: [file], title })
    return 'shared'
  } catch (e) {
    return (e as Error)?.name === 'AbortError' ? 'cancelled' : 'unsupported'
  }
}
