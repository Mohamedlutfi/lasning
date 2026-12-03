/**
 * Liten proxy för AI-läsningen (Cloudflare Worker). Nycklarna ligger som hemligheter här och når aldrig webbläsaren.
 * Samma logik som dev-servern: server/readPlate.ts och server/readText.ts.
 */
import { readPlate } from '../server/readPlate'
import { readText } from '../server/readText'

interface Env {
  PLATE_RECOGNIZER_TOKEN?: string
  OCR_SPACE_TOKEN?: string
  /** Bara den här sidan får anropa proxyn (webbläsare). T.ex. https://mohamedlutfi.github.io */
  ALLOWED_ORIGIN: string
}

const MAX_BYTES = 3_000_000

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin')
    const cors: Record<string, string> = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    }
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (origin !== env.ALLOWED_ORIGIN) return json(403, { error: 'origin' })
    if (req.method !== 'POST') return json(405, { error: 'method' })

    const path = new URL(req.url).pathname
    const route = path === '/api/read-plate' ? { token: env.PLATE_RECOGNIZER_TOKEN, run: readPlate } : path === '/api/read-text' ? { token: env.OCR_SPACE_TOKEN, run: readText } : null
    if (!route) return json(404, { error: 'not-found' })
    if (!route.token) return json(503, { error: 'not-configured' })

    const image = await req.arrayBuffer()
    if (image.byteLength === 0 || image.byteLength > MAX_BYTES) return json(413, { error: 'size' })
    const out = await route.run(image, route.token)
    return json(out.status, out.body)
  },
}
