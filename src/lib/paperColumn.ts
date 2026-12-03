/**
 * Läser bara kolumnen "Trailerno" på webbtools-utskriften. Med ordens positioner hittas rubriken, och sedan tas bara
 * orden som står under den. Tider, id-nummer och övriga kolumner ignoreras, vilket ger färre skräpnummer.
 * Hittas ingen rubrik läses hela sidans text (extractPlates) som förut.
 */
import { extractPlates } from './extract'
import { normalize } from './plates'
import type { OcrWord } from './ocr'

/** Rubriker för kolumnen med trailernummer. OCR läser "Trailerno" som TRAILERNO (versaler) eller med liten felläsning. */
const HEADER = /^TRAILER(NO|N0|NR|NUMMER)?$/

export interface BandLines {
  lines: OcrWord[][]
  /** Hela bandets text (reserv). */
  text: string
}

export interface ColumnResult {
  plates: string[]
  mode: 'column' | 'page'
  /** Antal rubriker som hittades (0 = ingen kolumn, hela sidan lästes). */
  headers: number
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b)
  return s.length ? s[s.length >> 1] : 0
}

/**
 * bands: OCR-rader för varje band på en sida (alla band delar x-koordinater).
 * Kolumnens läge tas från rubriken; i varje band justeras det mot var nummer faktiskt står (skeva foton driver i sidled).
 */
export function extractTrailerColumn(bands: BandLines[]): ColumnResult {
  const page = () => [...new Set(bands.flatMap((b) => extractPlates(b.text)))]

  // 1) Hitta rubriken "Trailerno" (första träffen räcker; samma kolumn på hela sidan)
  let header: OcrWord | undefined
  let headers = 0
  for (const b of bands)
    for (const line of b.lines)
      for (const w of line) {
        const t = normalize(w.text)
        if (t.length >= 7 && HEADER.test(t)) {
          headers++
          header ??= w
        }
      }
  if (!header) return { plates: page(), mode: 'page', headers: 0 }

  const hw = Math.max(40, header.x1 - header.x0)
  let expected = header.x0

  // 2) Per band: ord vars vänsterkant ligger nära kolumnen. Kolumnens vänsterkant uppskattas om från kandidaterna.
  const found: string[] = []
  for (const b of bands) {
    const near = (w: OcrWord, center: number, tol: number) => Math.abs(w.x0 - center) <= tol
    // första genomgången: grov (±1,2 × rubrikens bredd), för att hitta var nummer faktiskt står i det här bandet
    const rough = b.lines.flatMap((l) => l.filter((w) => near(w, expected, hw * 1.2)).filter((w) => extractPlates(w.text).length > 0))
    const center = rough.length >= 3 ? median(rough.map((w) => w.x0)) : expected
    if (rough.length >= 3) expected = center // driften följer med till nästa band
    for (const line of b.lines) {
      const words = line.filter((w) => near(w, center, hw * 0.7)).sort((a, c) => a.x0 - c.x0)
      if (!words.length) continue
      for (const p of extractPlates(words.map((w) => w.text).join(' '))) found.push(p)
    }
  }

  const column = [...new Set(found)]
  // Skydd: om rubriken var felläst eller kolumnen blev nästan tom, läs hela sidan i stället.
  const all = page()
  if (column.length < 3 || column.length < all.length * 0.4) return { plates: all, mode: 'page', headers }
  return { plates: column, mode: 'column', headers }
}
