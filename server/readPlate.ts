/**
 * Anropar Plate Recognizer (Snapshot Cloud). Används av dev-servern
 * (api-routen), så att API-nyckeln aldrig hamnar i webbläsaren.
 */
const ENDPOINT = 'https://api.platerecognizer.com/v1/plate-reader/'
// Regionstips förbättrar formatgissningen. Svenska först, sedan grannländer vi ofta ser.
const REGIONS = ['se', 'no', 'dk', 'fi', 'de', 'pl', 'lt', 'lv', 'ee', 'nl']

export interface PlateResponse {
  status: number
  body: { plate: string | null; score?: number } | { error: string }
}

export async function readPlate(image: ArrayBuffer | Uint8Array, token: string): Promise<PlateResponse> {
  const form = new FormData()
  form.append('upload', new Blob([image as BlobPart], { type: 'image/jpeg' }), 'plate.jpg')
  for (const r of REGIONS) form.append('regions', r)

  let res: Response
  try {
    res = await fetch(ENDPOINT, { method: 'POST', headers: { Authorization: `Token ${token}` }, body: form })
  } catch {
    return { status: 502, body: { error: 'upstream-unreachable' } }
  }
  if (res.status === 401 || res.status === 403) return { status: 401, body: { error: 'auth' } }
  if (res.status === 402 || res.status === 429) return { status: 429, body: { error: 'quota' } }
  if (!res.ok) return { status: 502, body: { error: `upstream-${res.status}` } }

  const json = (await res.json()) as { results?: { plate: string; score: number }[] }
  const best = [...(json.results ?? [])].sort((a, b) => b.score - a.score)[0]
  return { status: 200, body: best ? { plate: best.plate.toUpperCase(), score: best.score } : { plate: null } }
}
