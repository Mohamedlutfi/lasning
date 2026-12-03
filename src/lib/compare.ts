/**
 * Jämförelse mellan skannade nummer och papperslistan (webbtools).
 *  - IN: skannat men saknas på papperet (checka IN i webbtools)
 *  - UT: står på papperet men har inte skannats (checka UT)
 *  - KONTROLLERA: troliga läsfel – ett nummer från varje lista som är nästan lika
 *  - STÄMMER: finns i båda
 * Ren funktion utan beroenden. Containernummer jämförs som vanliga nummer.
 */
import { normalize } from './plates'

export interface ScannedItem {
  id: string
  plate: string
  category: string
}

export interface PairDecision {
  scanned: string
  paper: string
}

export interface ReviewPair {
  scanned: ScannedItem
  paper: string
}

export interface CompareResult {
  in: ScannedItem[]
  out: string[]
  check: ReviewPair[]
  match: ScannedItem[]
}

/** Tecken som ofta förväxlas vid läsning: 0/O, 1/I/L, 5/S, 8/B, 2/Z. */
const CONFUSABLE: Record<string, string> = { O: '0', I: '1', L: '1', S: '5', B: '8', Z: '2' }
export const canonical = (s: string) => [...s].map((c) => CONFUSABLE[c] ?? c).join('')

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length]
}

/** Poäng för hur lika två nummer är (lägre = mer lika), eller null om de inte liknar varandra. */
function similarity(a: string, b: string): number | null {
  if (a.length === b.length && canonical(a) === canonical(b)) return 0
  const d = levenshtein(a, b)
  return d <= 1 ? 1 : null
}

export function comparePlates(scanned: ScannedItem[], paper: string[], different: PairDecision[] = []): CompareResult {
  // Normalisera och ta bort dubbletter (första förekomsten vinner).
  const sMap = new Map<string, ScannedItem>()
  for (const s of scanned) {
    const key = normalize(s.plate)
    if (key && !sMap.has(key)) sMap.set(key, s)
  }
  const pSet = new Set<string>()
  for (const p of paper) {
    const key = normalize(p)
    if (key) pSet.add(key)
  }

  const match: ScannedItem[] = []
  const sLeft: string[] = []
  for (const [key, item] of sMap) {
    if (pSet.has(key)) match.push(item)
    else sLeft.push(key)
  }
  const pLeft = [...pSet].filter((p) => !sMap.has(p))

  // Par som användaren markerat OLIKA ska aldrig föreslås igen.
  const rejected = new Set(different.map((d) => `${normalize(d.scanned)}|${normalize(d.paper)}`))

  // Möjliga par, mest lika först. Varje nummer får ingå i högst ett par (ett nummer kan aldrig hamna i både IN/UT och i ett par).
  const candidates: { s: string; p: string; score: number }[] = []
  for (const s of sLeft)
    for (const p of pLeft) {
      if (rejected.has(`${s}|${p}`)) continue
      const score = similarity(s, p)
      if (score !== null) candidates.push({ s, p, score })
    }
  candidates.sort((a, b) => a.score - b.score || a.s.localeCompare(b.s) || a.p.localeCompare(b.p))

  const usedS = new Set<string>()
  const usedP = new Set<string>()
  const check: ReviewPair[] = []
  for (const c of candidates) {
    if (usedS.has(c.s) || usedP.has(c.p)) continue
    usedS.add(c.s)
    usedP.add(c.p)
    check.push({ scanned: sMap.get(c.s)!, paper: c.p })
  }

  const byPlate = (a: ScannedItem, b: ScannedItem) => normalize(a.plate).localeCompare(normalize(b.plate))
  return {
    in: sLeft.filter((s) => !usedS.has(s)).map((s) => sMap.get(s)!).sort(byPlate),
    out: pLeft.filter((p) => !usedP.has(p)).sort(),
    check: check.sort((a, b) => a.scanned.plate.localeCompare(b.scanned.plate)),
    match: match.sort(byPlate),
  }
}
