/**
 * Röstinmatning: tolkar talad text till tecken.
 * Förstår "A B C ett två tre", "abc 123" och bokstaveringsalfabetet ("Adam Bertil Cesar").
 */

const WORDS: Record<string, string> = {
  // Svenska bokstaveringsalfabetet
  adam: 'A', bertil: 'B', cesar: 'C', cesare: 'C', david: 'D', erik: 'E', filip: 'F', gustav: 'G', helge: 'H',
  ivar: 'I', johan: 'J', kalle: 'K', ludvig: 'L', martin: 'M', niklas: 'N', olof: 'O', petter: 'P',
  quintus: 'Q', rudolf: 'R', sigurd: 'S', tore: 'T', urban: 'U', viktor: 'V', wilhelm: 'W', xerxes: 'X',
  yngve: 'Y', zäta: 'Z', zeta: 'Z', zata: 'Z',
  // Bokstavsnamn som taligenkänningen ofta skriver ut som ord
  be: 'B', se: 'C', de: 'D', ef: 'F', eff: 'F', ge: 'G', hå: 'H', ha: 'H', ji: 'J', kå: 'K', ko: 'K',
  ell: 'L', el: 'L', em: 'M', ar: 'R', är: 'R', ess: 'S', es: 'S', te: 'T', ve: 'V', ex: 'X', ypsilon: 'Y',
  // Siffror
  noll: '0', nolla: '0', ett: '1', en: '1', ena: '1', två: '2', tva: '2', tre: '3', fyra: '4', fem: '5',
  sex: '6', sju: '7', åtta: '8', atta: '8', nio: '9',
  // Engelska siffror (om telefonen är inställd på engelska)
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
}

const FILLER = new Set(['och', 'sen', 'sedan', 'bindestreck', 'streck', 'mellanslag'])

export function parseSpoken(text: string): string {
  const tokens = text
    .toLowerCase()
    .replace(/[.,!?;:]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  let out = ''
  for (const tok of tokens) {
    if (FILLER.has(tok)) continue
    if (WORDS[tok]) {
      out += WORDS[tok]
    } else if (/^[a-zåäö0-9-]+$/.test(tok)) {
      // "a", "b", "123", "abc123" – enstaka tecken och sammanskrivna nummer
      out += tok.replace(/-/g, '').toUpperCase()
    }
  }
  return out.replace(/[^A-Z0-9]/g, '')
}

// ---- Web Speech API ----

interface RecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onresult: ((e: any) => void) | null
  onerror: ((e: any) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

function ctor(): (new () => RecognitionLike) | undefined {
  const w = window as any
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export function isVoiceSupported(): boolean {
  return typeof window !== 'undefined' && !!ctor()
}

export interface VoiceHandlers {
  onText: (text: string, final: boolean) => void
  onEnd: () => void
  onError: (message: string) => void
}

/** Startar lyssning. Returnerar en funktion som avbryter. */
export function startListening(h: VoiceHandlers): () => void {
  const Ctor = ctor()
  if (!Ctor) {
    h.onError('Röstinmatning stöds inte i den här webbläsaren.')
    h.onEnd()
    return () => {}
  }
  const rec = new Ctor()
  rec.lang = 'sv-SE'
  rec.interimResults = true
  rec.continuous = false
  rec.maxAlternatives = 1
  rec.onresult = (e: any) => {
    let text = ''
    let final = false
    for (let i = 0; i < e.results.length; i++) {
      text += e.results[i][0].transcript + ' '
      if (e.results[i].isFinal) final = true
    }
    h.onText(text.trim(), final)
  }
  rec.onerror = (e: any) => {
    const code = e?.error
    h.onError(
      code === 'not-allowed' || code === 'service-not-allowed'
        ? 'Mikrofonen är blockerad. Tillåt den i webbläsarens inställningar.'
        : code === 'no-speech'
          ? 'Hörde inget. Försök igen.'
          : code === 'network'
            ? 'Röstigenkänningen behöver internet.'
            : 'Röstinmatningen misslyckades.',
    )
  }
  rec.onend = () => h.onEnd()
  try {
    rec.start()
  } catch {
    h.onError('Kunde inte starta mikrofonen.')
    h.onEnd()
  }
  return () => {
    try {
      rec.abort()
    } catch {
      /* ignorera */
    }
  }
}
