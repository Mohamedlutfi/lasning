/** Klient mot /api/read-plate (Plate Recognizer via vår egen server – nyckeln finns aldrig här). */

/**
 * Adress till servern som håller AI-nycklarna. Tom = dev-servern. På GitHub Pages finns ingen server,
 * så sätt VITE_API_BASE till en annan adress om du har en egen server, eller låt AI vara av: appen faller då tillbaka på lokal OCR.
 */
const API = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? ''

/** Poäng (0–1) från och med vilken ett AI-läst nummer läggs till automatiskt. */
export const AI_AUTO_ADD_SCORE = 0.85

/** Permanent otillgänglig (inte konfigurerad, fel nyckel, slut på kvot) – sluta anropa. */
export class AiUnavailable extends Error {
  constructor(public reason: 'not-configured' | 'auth' | 'quota') {
    super(reason)
  }
}

export interface AiResult {
  plate: string | null
  score: number
}

export async function aiReadPlate(image: Blob): Promise<AiResult> {
  const res = await fetch(`${API}/api/read-plate`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: image })
  if (res.status === 503 || res.status === 404 || res.status === 405) throw new AiUnavailable('not-configured')
  if (res.status === 401) throw new AiUnavailable('auth')
  if (res.status === 429) throw new AiUnavailable('quota')
  if (!res.ok) throw new Error(`ai ${res.status}`) // tillfälligt fel – försök igen senare
  const json = (await res.json()) as { plate: string | null; score?: number }
  return { plate: json.plate, score: json.score ?? 0 }
}

/** Moln-OCR (OCR.space) för containernummer: returnerar rå text. */
export async function cloudReadText(image: Blob): Promise<string> {
  const res = await fetch(`${API}/api/read-text`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: image })
  if (res.status === 503 || res.status === 404 || res.status === 405) throw new AiUnavailable('not-configured')
  if (res.status === 401) throw new AiUnavailable('auth')
  if (res.status === 429) throw new AiUnavailable('quota')
  if (!res.ok) throw new Error(`ocr ${res.status}`)
  return ((await res.json()) as { text: string }).text ?? ''
}

export const AI_MESSAGES: Record<AiUnavailable['reason'], string> = {
  'not-configured': 'AI är inte inställd (saknar API-nyckel). Kör lokal OCR.',
  auth: 'AI-nyckeln godkändes inte. Kör lokal OCR.',
  quota: 'AI-kvoten är slut. Kör lokal OCR.',
}

export const CLOUD_TEXT_MESSAGES: Record<AiUnavailable['reason'], string> = {
  'not-configured': 'Moln-OCR för containrar är inte inställd (saknar OCR_SPACE_TOKEN). Kör lokal läsning.',
  auth: 'Moln-OCR-nyckeln godkändes inte. Kör lokal läsning.',
  quota: 'Moln-OCR-kvoten är slut. Kör lokal läsning.',
}
