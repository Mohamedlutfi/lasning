/**
 * Regler för registreringsnummer. Ren logik utan beroenden – enkel att testa.
 */

export type PlateKind = 'plate' | 'container'

export interface ResolvedPlate {
  /** Värdet som sparas (normaliserat, ev. OCR-rättat). */
  value: string
  kind: PlateKind
  /** True om OCR-rättning ändrade strängen. */
  corrected: boolean
}

/** Versaler, utan mellanslag, bindestreck eller andra tecken än A-Z/0-9. */
export function normalize(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

// ---------------------------------------------------------------------------
// Svenska skyltar: ABC123 eller ABC12D
// ---------------------------------------------------------------------------

const SWEDISH = /^[A-Z]{3}\d{2}[\dA-Z]$/

export function isSwedishPlate(s: string): boolean {
  return SWEDISH.test(s)
}

/** OCR-förväxlingar: siffra som skulle varit bokstav (bokstavsposition). */
const DIGIT_TO_LETTER: Record<string, string> = { '0': 'O', '8': 'B', '5': 'S', '2': 'Z' }
/** OCR-förväxlingar: bokstav som skulle varit siffra (sifferposition). */
const LETTER_TO_DIGIT: Record<string, string> = { O: '0', I: '1', S: '5', B: '8', Z: '2' }

/**
 * Vanliga utländska format som aldrig får "rättas" till svenskt, även om en
 * rättning skulle ge ett giltigt svenskt nummer (t.ex. TR8647 -> TRB647).
 *   FL4199 / BH7747 / TR8647 : två bokstäver + fyra siffror
 *   494YNM                   : tre siffror + tre bokstäver
 */
const FOREIGN_SHAPES = [/^[A-Z]{2}\d{4}$/, /^\d{3}[A-Z]{3}$/]

/**
 * Försöker rätta OCR-fel till ett svenskt nummer. Rättar bara positionerna
 * 0-4 (pos 5 kan vara både siffra och bokstav) och bara om strängen inte
 * redan ser giltig ut och inte har ett känt utländskt format.
 */
export function correctSwedish(s: string): string | null {
  if (s.length !== 6) return null
  if (SWEDISH.test(s)) return null
  if (FOREIGN_SHAPES.some((re) => re.test(s))) return null

  let out = ''
  for (let i = 0; i < 6; i++) {
    const c = s[i]
    if (i <= 2) {
      if (/[A-Z]/.test(c)) out += c
      else if (DIGIT_TO_LETTER[c]) out += DIGIT_TO_LETTER[c]
      else return null
    } else if (i <= 4) {
      if (/\d/.test(c)) out += c
      else if (LETTER_TO_DIGIT[c]) out += LETTER_TO_DIGIT[c]
      else return null
    } else {
      out += c
    }
  }
  return SWEDISH.test(out) ? out : null
}

// ---------------------------------------------------------------------------
// Containrar: ISO 6346
// ---------------------------------------------------------------------------

const CONTAINER_SHAPE = /^[A-Z]{3}[UJZ]\d{7}$/

/** Bokstavsvärden enligt ISO 6346: A=10, B=12 ... (multipler av 11 hoppas över). */
function letterValue(ch: string): number {
  let v = 10
  for (let c = 65; c <= ch.charCodeAt(0); c++) {
    if (v % 11 === 0) v++
    if (c === ch.charCodeAt(0)) return v
    v++
  }
  return v
}

/** Beräknar kontrollsiffra (0-9) för de första 10 tecknen. */
export function containerCheckDigit(first10: string): number {
  let sum = 0
  for (let i = 0; i < 10; i++) {
    const ch = first10[i]
    const v = /\d/.test(ch) ? Number(ch) : letterValue(ch)
    sum += v * 2 ** i
  }
  return (sum % 11) % 10
}

/** Giltigt containernummer: rätt format OCH stämmande kontrollsiffra. */
export function isValidContainer(s: string): boolean {
  if (!CONTAINER_SHAPE.test(s)) return false
  return containerCheckDigit(s.slice(0, 10)) === Number(s[10])
}

/** Ser ut som ett containernummer (11 tecken, 4 bokstäver + 7 siffror) – oavsett kontrollsiffra. */
function looksLikeContainer(s: string): boolean {
  return /^[A-Z]{4}\d{7}$/.test(s)
}

/**
 * OCR-rättning för containrar: bokstavsdelen (4 första) och siffrorna (7 sista).
 * Godtas bara om kontrollsiffran stämmer efteråt.
 */
function correctContainer(s: string, maxChanges = 11): string | null {
  if (s.length !== 11) return null
  let out = ''
  let changes = 0
  for (let i = 0; i < 11; i++) {
    const c = s[i]
    let r: string | undefined
    if (i < 4) r = /[A-Z]/.test(c) ? c : DIGIT_TO_LETTER[c]
    else r = /\d/.test(c) ? c : LETTER_TO_DIGIT[c]
    if (r === undefined) return null
    if (r !== c) changes++
    out += r
  }
  return changes <= maxChanges && isValidContainer(out) ? out : null
}

/**
 * Letar containernummer i fri text (t.ex. från moln-OCR): "SEGU 406509 8", flera rader, brus runt om.
 * Bara nummer med stämmande kontrollsiffra returneras. Exakta träffar först; OCR-rättade (högst 2 tecken) efter.
 */
export function findContainers(text: string, opts: { correct?: boolean } = {}): ResolvedPlate[] {
  const correct = opts.correct ?? true
  const s = normalize(text)
  const exact: ResolvedPlate[] = []
  const fixed: ResolvedPlate[] = []
  const seen = new Set<string>()
  for (let i = 0; i + 11 <= s.length; i++) {
    const w = s.slice(i, i + 11)
    if (isValidContainer(w)) {
      if (!seen.has(w)) exact.push({ value: w, kind: 'container', corrected: false })
      seen.add(w)
    } else {
      const f = correct ? correctContainer(w, 2) : null
      if (f && !seen.has(f)) {
        seen.add(f)
        fixed.push({ value: f, kind: 'container', corrected: true })
      }
    }
  }
  return [...exact, ...fixed]
}

// ---------------------------------------------------------------------------
// Samlad tolkning
// ---------------------------------------------------------------------------

export interface ResolveOptions {
  /**
   * strict (autoläge/OCR): kräver rimlig längd och både bokstav och siffra,
   * så att OCR-skräp inte hamnar i listan.
   * lenient (manuell/röst): godtar vad användaren skriver, utom ogiltiga containernummer.
   */
  strict?: boolean
  /**
   * Kameraläge: den blå EU-fältet på svenska skyltar (med ett "S") och skyltkanter
   * läses ofta som 1-2 extra tecken (S, I, 1, L) före numret. Ta bort dem – men bara
   * om resten är ett giltigt svenskt nummer, så att utländska nummer aldrig skadas.
   */
  stripBand?: boolean
}

/**
 * OCR sätter ibland in ett extra "I" (skiljestreck mellan tecken, skyltkant). Om strängen är
 * 7 tecken och ett enda borttaget "I" ger ett giltigt (eventuellt OCR-rättat) svenskt nummer,
 * använd det. Bara "I", inte "1", så att t.ex. tyska nummer med siffror aldrig påverkas.
 */
export function dropStrayI(s: string): string {
  if (s.length !== 7) return s
  const found = new Set<string>()
  for (let i = 1; i < 7; i++) {
    if (s[i] !== 'I') continue
    const t = s.slice(0, i) + s.slice(i + 1)
    if (isSwedishPlate(t)) found.add(t)
    else {
      const fixed = correctSwedish(t)
      if (fixed) found.add(fixed)
    }
  }
  return found.size === 1 ? [...found][0] : s
}

/** Tar bort 1-2 inledande brustecken (S/I/1/L från EU-fältet) om resten är ett giltigt svenskt nummer. */
export function stripEuBand(s: string): string {
  for (const n of [1, 2]) {
    if (s.length === 6 + n && /^[SIL1]+$/.test(s.slice(0, n)) && isSwedishPlate(s.slice(n))) {
      return s.slice(n)
    }
  }
  return s
}

/**
 * Tolkar en rå sträng (OCR, tangentbord, röst) till ett sparbart nummer.
 * Returnerar null om det inte ska sparas.
 */
export function resolvePlate(raw: string, opts: ResolveOptions = {}): ResolvedPlate | null {
  const strict = opts.strict ?? true
  let s = normalize(raw)
  if (opts.stripBand) s = dropStrayI(stripEuBand(s))
  if (!s) return null

  // Container (11 tecken eller något som liknar ett): bara giltiga nummer godtas.
  if (isValidContainer(s)) return { value: s, kind: 'container', corrected: false }
  if (s.length === 11) {
    const fixed = correctContainer(s)
    if (fixed) return { value: fixed, kind: 'container', corrected: true }
    if (looksLikeContainer(s) || /^[A-Z]{3}[UJZ]/.test(s)) return null // fel kontrollsiffra
  }

  if (isSwedishPlate(s)) return { value: s, kind: 'plate', corrected: false }

  const fixed = correctSwedish(s)
  if (fixed) return { value: fixed, kind: 'plate', corrected: true }

  // Övriga (utländska) skyltar sparas precis som de lästs.
  if (strict) {
    if (s.length < 5 || s.length > 8) return null
    if (!/[A-Z]/.test(s) || !/\d/.test(s)) return null
  } else if (s.length < 2 || s.length > 12) {
    return null
  }
  return { value: s, kind: 'plate', corrected: false }
}
