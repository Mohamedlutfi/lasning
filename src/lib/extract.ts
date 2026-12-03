/**
 * Plockar ut regnummer och containernummer ur fri text (OCR av en pappers-lista) eller ur
 * kalkylblad. Använder samma regler som skanningen (resolvePlate / findContainers).
 */
import { findContainers, isSwedishPlate, normalize, resolvePlate } from './plates'

/** Rubriker som tyder på att kolumnen innehåller regnummer. */
/** Rubrik för trailer-kolumnen (webbtools: "Trailerno"). */
const TRAILER_HEADER = /trailer/i
const PLATE_HEADER = /(reg\.?\s?-?nr|regnummer|registrering|reg\.?\s?nummer|plate|license|fordon|bil|trailer|nummer)/i

/** Fritext (OCR): containrar först, sedan enstaka ord och sammanslagna grannord ("ABC 123"). Unika, i läsordning. */
export function extractPlates(text: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const add = (v: string) => {
    if (!seen.has(v)) {
      seen.add(v)
      out.push(v)
    }
  }

  for (const line of text.split(/\r?\n/)) {
    // "429857YJC470" (id + nummer utan mellanrum) delas där en lång siffergrupp övergår i bokstäver.
    const tokens = line
      .split(/\s+/)
      .map(normalize)
      .filter(Boolean)
      .flatMap((t) => t.replace(/(\d{5,})(?=[A-Z])/g, '$1 ').split(' '))
      .filter(Boolean)
    const containerHits = findContainers(line, { correct: false }) // papper: bara exakta kontrollsiffror (ingen rättning som skapar skräp)
    const covered = new Set<number>() // tokenindex som ingår i ett containernummer

    // Containrar: hitta vilka tokens som bildar numret så att de inte också tolkas som skyltar.
    for (const c of containerHits) {
      add(c.value)
      for (let i = 0; i < tokens.length; i++) {
        let acc = ''
        for (let j = i; j < Math.min(tokens.length, i + 4); j++) {
          acc += tokens[j]
          if (acc.length > 11) break
          if (c.value.startsWith(acc) && acc.length >= 4 && j >= i && acc.length === 11) {
            for (let k = i; k <= j; k++) covered.add(k)
          }
        }
      }
    }

    for (let i = 0; i < tokens.length; i++) {
      if (covered.has(i)) continue
      // Längst sammanslagning först, men bara till svenska format (ABC 123, ABC 12 D). Annars blir "Totalt 12" ett nummer.
      // Ett enstaka ord får vara vilket nummer som helst (utländska format).
      let taken = 0
      for (const n of [3, 2, 1]) {
        if (i + n > tokens.length) continue
        if ([...Array(n).keys()].some((k) => covered.has(i + k))) continue
        const joined = tokens.slice(i, i + n).join('')
        if (joined.length > 8) continue
        // Ett nummer helt utan bokstäver är ingen skylt (t.ex. artikel-/ordernummer 005602). Utan det här skulle OCR-rättningen
        // göra om 005602 till OOS602.
        if (!/[A-Z]/.test(joined)) continue
        const r = resolvePlate(joined, { strict: true })
        if (!r || r.kind !== 'plate') continue
        if (n > 1 && !isSwedishPlate(r.value)) continue
        add(r.value)
        taken = n
        break
      }
      if (taken > 1) i += taken - 1
      if (taken === 0) {
        // Whitelisten i OCR tappar mellanrum och bindestreck, så "ABC 123" + datum "12-01" blir "ABC1231201".
        // Plocka då ett nummer ur början av det långa ordet.
        const tok = tokens[i]
        if (tok.length > 8) {
          const m = tok.match(/^[A-Z]{3}\d{2}[A-Z\d]/) ?? tok.match(/^[A-Z]{2}\d{4}/) ?? tok.match(/^\d{3}[A-Z]{3}/)
          const r = m ? resolvePlate(m[0], { strict: true }) : null
          if (r && r.kind === 'plate') add(r.value)
        }
      }
    }
  }
  return out
}

/** En cell som regnummer. Celler helt utan bokstäver (t.ex. 005602) är koder, inte skyltar. */
function plateFromCell(v: string) {
  return /[A-Za-z]/.test(v) ? resolvePlate(v, { strict: true }) : null
}

/** Hur många gånger en kolumn ser ut som regnummer, för att välja rätt kolumn. */
function plateCount(values: unknown[]): number {
  let n = 0
  for (const v of values) {
    const r = typeof v === 'string' || typeof v === 'number' ? plateFromCell(String(v)) : null
    if (r) n++
  }
  return n
}

export interface SheetExtract {
  plates: string[]
  /** Hur nummer hittades: via en tydlig kolumn eller genom att söka i alla celler. */
  mode: 'column' | 'all-cells'
  /** Kolumnrubrik om en kolumn användes. */
  column?: string
}

/**
 * tables: ett kalkylblad = rader av celler. Om ett blad har en tydlig regnummer-kolumn (rubrik som matchar,
 * eller en kolumn där de flesta celler är nummer) används den i första hand, annars söks alla celler.
 */
export function extractFromTables(tables: unknown[][][]): SheetExtract {
  // Finns en kolumn med rubrik "Trailer…" (t.ex. Trailerno i webbtools) läses BARA den. Andra kolumner (bil, id, tider) ignoreras.
  const trailerOnly: string[] = []
  let trailerHeader: string | undefined
  for (const rows of tables) {
    const hr = rows.slice(0, 5).findIndex((r) => r.some((c) => typeof c === 'string' && TRAILER_HEADER.test(c)))
    if (hr < 0) continue
    rows[hr].forEach((h, col) => {
      if (typeof h !== 'string' || !TRAILER_HEADER.test(h)) return
      for (const row of rows.slice(hr + 1)) {
        const v = row[col]
        if (v === undefined || v === null) continue
        const r = plateFromCell(String(v))
        if (r) trailerOnly.push(r.value)
        else trailerOnly.push(...extractPlates(String(v)))
      }
      trailerHeader ??= h
    })
  }
  if (trailerOnly.length) return { plates: [...new Set(trailerOnly)], mode: 'column', column: trailerHeader }

  const fromColumns: string[] = []
  let usedColumn: string | undefined

  for (const rows of tables) {
    if (!rows.length) continue
    const width = Math.max(...rows.map((r) => r.length))
    const headerRow = rows.slice(0, 5).findIndex((r) => r.some((c) => typeof c === 'string' && PLATE_HEADER.test(c)))
    for (let col = 0; col < width; col++) {
      const values = rows.map((r) => r[col])
      const header = headerRow >= 0 ? rows[headerRow][col] : undefined
      const named = typeof header === 'string' && PLATE_HEADER.test(header)
      const body = headerRow >= 0 ? values.slice(headerRow + 1) : values
      const nonEmpty = body.filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
      const hits = plateCount(body)
      // Tydlig kolumn: rätt rubrik med minst ett träff, eller minst 70 % av cellerna är nummer (minst 3 st).
      if ((named && hits > 0) || (hits >= 3 && hits >= nonEmpty.length * 0.7)) {
        for (const v of body) {
          if (v === undefined || v === null) continue
          const s = String(v)
          const r = plateFromCell(s)
          if (r) fromColumns.push(r.value)
          else for (const p of extractPlates(s)) fromColumns.push(p)
        }
        if (!usedColumn && typeof header === 'string') usedColumn = header
      }
    }
  }
  if (fromColumns.length) return { plates: [...new Set(fromColumns)], mode: 'column', column: usedColumn }

  const all: string[] = []
  for (const rows of tables)
    for (const row of rows)
      for (const cell of row) {
        if (cell === undefined || cell === null) continue
        const s = String(cell)
        const r = plateFromCell(s)
        if (r) all.push(r.value)
        else all.push(...extractPlates(s))
      }
  return { plates: [...new Set(all)], mode: 'all-cells' }
}
