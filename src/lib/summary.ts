/**
 * Bygger sammanfattningen som skickas till vakten (text) och som skrivs ut (tabell).
 * Ren funktion utan beroenden på gränssnittet.
 */
import type { FixedVehicle } from '../config/fixedVehicles'
import { normalize } from './plates'
import type { CompareResult } from './compare'

export interface SummaryInput {
  /** Låsningens starttid (visas i rubriken). */
  date: Date
  compare: CompareResult
  hasPaper: boolean
  /** Avbockade rader i jämförelsen (nyckel = action + normaliserat nummer). */
  checks: { action: 'in' | 'out'; plate: string; done: boolean }[]
  quick: { key: string; state: 'here' | 'absent' }[]
  vehicles: FixedVehicle[]
  scannedCount: number
  paperCount: number
  /** Visningsnamn för en kategori, t.ex. 'bil' → 'Bil'. */
  categoryLabel: (category: string) => string
}

export interface SummaryRow {
  main: string
  /** Visas i parentes i texten och som egen kolumn i tabellen (t.ex. kategori). */
  detail?: string
  /** True om raden ska ha en kryssruta i utskriften. */
  box: boolean
}

export interface SummarySection {
  kind: 'in' | 'out' | 'check' | 'quick' | 'note'
  /** Rubrik utan antal, t.ex. "CHECKA IN". */
  title: string
  count?: number
  rows: SummaryRow[]
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 2026-12-03 21:30 */
export function formatStamp(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** [1,2,3,4,6] → "1–4, 6" */
export function compressRanges(nums: number[]): string {
  const sorted = [...new Set(nums)].sort((a, b) => a - b)
  const parts: string[] = []
  for (let i = 0; i < sorted.length; ) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++
    parts.push(j - i >= 2 ? `${sorted[i]}–${sorted[j]}` : sorted.slice(i, j + 1).join(', '))
    i = j + 1
  }
  return parts.join(', ')
}

const STATE_LABEL = { here: 'på plats', absent: 'ej här', none: 'ej markerad' } as const

/** SNABB: ett rad per grupp och läge, t.ex. "Epoq 1–4, 6: på plats". */
function quickRows(vehicles: FixedVehicle[], quick: SummaryInput['quick']): SummaryRow[] {
  const stateOf = new Map(quick.map((q) => [q.key, q.state]))
  const groups: string[] = []
  for (const v of vehicles) if (!groups.includes(v.group)) groups.push(v.group)

  const rows: SummaryRow[] = []
  for (const group of groups) {
    const members = vehicles.filter((v) => v.group === group)
    for (const st of ['here', 'absent', 'none'] as const) {
      const inState = members.filter((v) => (stateOf.get(v.id) ?? 'none') === st)
      if (!inState.length) continue
      const numbered = inState.filter((v) => v.n !== undefined)
      const plain = inState.filter((v) => v.n === undefined)
      const names = [
        ...(numbered.length ? [`${group} ${compressRanges(numbered.map((v) => v.n!))}`] : []),
        ...plain.map((v) => v.label),
      ]
      rows.push({ main: `${names.join(', ')}: ${STATE_LABEL[st]}`, box: false })
    }
  }
  return rows
}

export function buildSections(input: SummaryInput): SummarySection[] {
  const { compare, hasPaper, checks, quick, vehicles } = input
  const done = (action: 'in' | 'out', plate: string) => checks.some((c) => c.action === action && c.plate === normalize(plate) && c.done)
  const sections: SummarySection[] = []

  if (!hasPaper) {
    sections.push({ kind: 'note', title: '', rows: [{ main: 'Ingen papperslista inlagd, så ingen jämförelse är gjord.', box: false }] })
  } else {
    const inRows = compare.in.filter((i) => !done('in', i.plate)).map((i): SummaryRow => ({ main: i.plate, detail: input.categoryLabel(i.category), box: true }))
    const outRows = compare.out.filter((p) => !done('out', p)).map((p): SummaryRow => ({ main: p, box: true }))
    const checkRows = compare.check.map((c): SummaryRow => ({ main: `Skannad ${c.scanned.plate} / Papper ${c.paper}`, box: false }))
    if (inRows.length) sections.push({ kind: 'in', title: 'CHECKA IN', count: inRows.length, rows: inRows })
    if (outRows.length) sections.push({ kind: 'out', title: 'CHECKA UT', count: outRows.length, rows: outRows })
    if (checkRows.length) sections.push({ kind: 'check', title: 'KONTROLLERA', count: checkRows.length, rows: checkRows })
    if (!inRows.length && !outRows.length && !checkRows.length) {
      sections.push({ kind: 'note', title: '', rows: [{ main: 'Inget att checka in eller ut.', box: false }] })
    }
  }

  const q = quickRows(vehicles, quick)
  if (q.length) sections.push({ kind: 'quick', title: 'SNABB', rows: q })
  return sections
}

export function buildSummaryText(input: SummaryInput): string {
  const out: string[] = [`LÅSNING ${formatStamp(input.date)}`]
  for (const s of buildSections(input)) {
    out.push('')
    if (s.kind === 'note') {
      out.push(...s.rows.map((r) => r.main))
      continue
    }
    out.push(`${s.title}${s.count !== undefined ? ` (${s.count})` : ''}:`)
    for (const r of s.rows) out.push(`• ${r.main}${r.detail ? ` (${r.detail})` : ''}`)
  }
  out.push('', `Skannade: ${input.scannedCount} | På papper: ${input.paperCount}`)
  return out.join('\n')
}
