/**
 * Allmän text-OCR via OCR.space (gratis nivå). Används för containernummer; klienten
 * letar själv upp nummer med stämmande kontrollsiffra i texten.
 */
const ENDPOINT = 'https://api.ocr.space/parse/image'

export interface TextResponse {
  status: number
  body: { text: string } | { error: string }
}

export async function readText(image: ArrayBuffer | Uint8Array, token: string): Promise<TextResponse> {
  const form = new FormData()
  form.append('file', new Blob([image as BlobPart], { type: 'image/jpeg' }), 'scan.jpg')
  form.append('language', 'eng')
  form.append('OCREngine', '2') // bättre på nummer och udda typsnitt
  form.append('scale', 'true')
  form.append('detectOrientation', 'true')

  let res: Response
  try {
    res = await fetch(ENDPOINT, { method: 'POST', headers: { apikey: token }, body: form })
  } catch {
    return { status: 502, body: { error: 'upstream-unreachable' } }
  }
  if (res.status === 401 || res.status === 403) return { status: 401, body: { error: 'auth' } }
  if (res.status === 429) return { status: 429, body: { error: 'quota' } }
  if (!res.ok) return { status: 502, body: { error: `upstream-${res.status}` } }

  const json = (await res.json()) as {
    IsErroredOnProcessing?: boolean
    ErrorMessage?: string | string[]
    ParsedResults?: { ParsedText?: string }[]
  }
  if (json.IsErroredOnProcessing) {
    const msg = String(Array.isArray(json.ErrorMessage) ? json.ErrorMessage.join(' ') : (json.ErrorMessage ?? '')).toLowerCase()
    if (/key|auth/.test(msg)) return { status: 401, body: { error: 'auth' } }
    if (/limit|quota|exceed/.test(msg)) return { status: 429, body: { error: 'quota' } }
    return { status: 502, body: { error: 'upstream-error' } }
  }
  return { status: 200, body: { text: (json.ParsedResults ?? []).map((r) => r.ParsedText ?? '').join('\n') } }
}
