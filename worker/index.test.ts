import { describe, expect, it } from 'vitest'
import worker from './index'

const ORIGIN = 'https://mohamedlutfi.github.io'
const call = (path: string, init: RequestInit & { headers?: Record<string, string> }, env = {}) =>
  worker.fetch(new Request(`https://x.workers.dev${path}`, init), { ALLOWED_ORIGIN: ORIGIN, ...env })

describe('AI-proxy', () => {
  it('svarar förfrågan (preflight) med rätt CORS', async () => {
    const r = await call('/api/read-plate', { method: 'OPTIONS', headers: { Origin: ORIGIN } })
    expect(r.status).toBe(204)
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
  })
  it('nekar andra sidor', async () => {
    const r = await call('/api/read-plate', { method: 'POST', headers: { Origin: 'https://annan.se' }, body: 'x' })
    expect(r.status).toBe(403)
  })
  it('503 när nyckel saknas, 404 på okänd adress, 413 på för stor bild', async () => {
    const h = { Origin: ORIGIN }
    expect((await call('/api/read-plate', { method: 'POST', headers: h, body: 'x' })).status).toBe(503)
    expect((await call('/api/annat', { method: 'POST', headers: h, body: 'x' })).status).toBe(404)
    const big = new Uint8Array(3_000_001)
    expect((await call('/api/read-plate', { method: 'POST', headers: h, body: big }, { PLATE_RECOGNIZER_TOKEN: 't' })).status).toBe(413)
  })
})
