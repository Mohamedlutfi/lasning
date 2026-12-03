import type { Category } from '../lib/categories'
import type { CheckAction, QuickState } from './types'

/**
 * En låsning som ren data: skannade nummer, papperslista, bockar, par-beslut och snabbcheck.
 * Används för säkerhetskopia (fil) och för att skicka låsningen till en annan telefon (länk eller fil).
 * Inga id eller tidsstämplar per rad – mottagaren skapar egna, så att det aldrig kan bli dubbletter.
 */
export interface Snapshot {
  v: 1
  app: 'lasning'
  name: string
  createdAt: number
  endedAt?: number
  /** När ögonblicksbilden togs. */
  savedAt: number
  entries: { plate: string; category: Category; createdAt: number }[]
  paper: string[]
  checks: { action: CheckAction; plate: string; done: boolean }[]
  decisions: { scanned: string; paper: string }[]
  quick: { key: string; state: QuickState }[]
}

const CATEGORY_IDS = new Set<string>(['trailer', 'bil', 'container'])

/** Kontrollerar och rensar data från en fil eller länk. Returnerar null om det inte är en låsning. */
export function parseSnapshot(raw: unknown): Snapshot | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (r.app !== 'lasning' || r.v !== 1) return null
  const str = (x: unknown, max = 40) => (typeof x === 'string' && x.length > 0 && x.length <= max ? x : null)
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
  const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x.slice(0, 5000) : [])
  const name = typeof r.name === 'string' ? r.name.slice(0, 80) : 'Mottagen låsning'
  const now = Date.now()

  const entries: Snapshot['entries'] = []
  for (const e of arr(r.entries) as Record<string, unknown>[]) {
    const plate = str(e?.plate)
    const category = typeof e?.category === 'string' && CATEGORY_IDS.has(e.category) ? (e.category as Category) : null
    if (plate && category) entries.push({ plate, category, createdAt: num(e.createdAt) ?? now })
  }
  const paper = arr(r.paper).map((p) => str(p)).filter((p): p is string => !!p)
  const checks: Snapshot['checks'] = []
  for (const c of arr(r.checks) as Record<string, unknown>[]) {
    const plate = str(c?.plate)
    if (plate && (c.action === 'in' || c.action === 'out')) checks.push({ action: c.action, plate, done: c.done === true })
  }
  const decisions: Snapshot['decisions'] = []
  for (const d of arr(r.decisions) as Record<string, unknown>[]) {
    const scanned = str(d?.scanned)
    const paperPlate = str(d?.paper)
    if (scanned && paperPlate) decisions.push({ scanned, paper: paperPlate })
  }
  const quick: Snapshot['quick'] = []
  for (const q of arr(r.quick) as Record<string, unknown>[]) {
    const key = str(q?.key, 60)
    if (key && (q.state === 'here' || q.state === 'absent')) quick.push({ key, state: q.state })
  }
  return {
    v: 1,
    app: 'lasning',
    name,
    createdAt: num(r.createdAt) ?? now,
    endedAt: num(r.endedAt) ?? undefined,
    savedAt: num(r.savedAt) ?? now,
    entries,
    paper,
    checks,
    decisions,
    quick,
  }
}

// --- Länk: komprimerad JSON i adressens # -----------------------------------------------------
// Allt stannar i webbläsaren: adressfragmentet (#...) skickas aldrig till någon server.

const b64url = (bytes: Uint8Array) => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromB64url = (t: string) => {
  const s = atob(t.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream))
  return new Uint8Array(await out.arrayBuffer())
}

/** Kortar ner ögonblicksbilden till det som behövs i en länk (utan upprepade nyckelnamn). */
function pack(s: Snapshot) {
  return [
    s.name,
    s.createdAt,
    s.endedAt ?? 0,
    s.savedAt,
    s.entries.map((e) => [e.plate, e.category[0], e.createdAt]),
    s.paper,
    s.checks.map((c) => [c.action === 'in' ? 'i' : 'o', c.plate, c.done ? 1 : 0]),
    s.decisions.map((d) => [d.scanned, d.paper]),
    s.quick.map((q) => [q.key, q.state === 'here' ? 1 : 0]),
  ]
}
const CAT: Record<string, Category> = { t: 'trailer', b: 'bil', c: 'container' }
function unpack(a: unknown): Snapshot | null {
  if (!Array.isArray(a) || a.length < 9) return null
  const [name, createdAt, endedAt, savedAt, entries, paper, checks, decisions, quick] = a as [string, number, number, number, [string, string, number][], string[], [string, string, number][], [string, string][], [string, number][]]
  return parseSnapshot({
    v: 1,
    app: 'lasning',
    name,
    createdAt,
    endedAt: endedAt || undefined,
    savedAt,
    entries: entries.map(([plate, c, t]) => ({ plate, category: CAT[c], createdAt: t })),
    paper,
    checks: checks.map(([x, plate, d]) => ({ action: x === 'i' ? 'in' : 'out', plate, done: d === 1 })),
    decisions: decisions.map(([scanned, p]) => ({ scanned, paper: p })),
    quick: quick.map(([key, st]) => ({ key, state: st === 1 ? 'here' : 'absent' })),
  })
}

export const LINK_PREFIX = '#/i/'

/** Skapar en länk till appens adress med låsningen inbakad. Fungerar utan server. */
export async function snapshotToLink(s: Snapshot, base: string): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(pack(s)))
  const packed = await pipe(json, new CompressionStream('deflate-raw'))
  return base.split('#')[0] + LINK_PREFIX + b64url(packed)
}

/** Läser tillbaka en låsning ur länkdelen efter `#/i/`. Null om länken är trasig eller klippt. */
export async function snapshotFromLinkData(data: string): Promise<Snapshot | null> {
  try {
    const bytes = await pipe(fromB64url(data), new DecompressionStream('deflate-raw'))
    return unpack(JSON.parse(new TextDecoder().decode(bytes)))
  } catch {
    return null
  }
}

/** Länkar längre än så här går inte att skicka tillförlitligt i alla appar. Då används filen. */
export const MAX_LINK_CHARS = 6000

export function snapshotFileName(s: Snapshot) {
  return `${s.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'lasning'}.lasning.json`
}

export const summarize = (s: Snapshot) => ({
  scanned: s.entries.length,
  paper: s.paper.length,
  checked: s.checks.filter((c) => c.done).length,
  quick: s.quick.length,
})
