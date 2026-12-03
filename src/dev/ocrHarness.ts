/**
 * Utvecklingsverktyg (importeras inte av appen): ritar syntetiska skyltar och kör dem genom
 * samma OCR-kedja som kameran. Kör i webbläsarens konsol på dev-servern:
 *   (await import('/src/dev/ocrHarness.ts')).runHarness()
 */
import { findContainers } from '../lib/plates'
import { initOcr, interpretLine, prepareLine, recognizeBlock, recognizeLine } from '../lib/ocr'

interface Scene {
  text: string
  band?: boolean
  bg?: string
  plateBg?: string
  fg?: string
  font?: string
  plateW?: number
  blur?: number
  noise?: number
}

export function drawScene({
  text,
  band = false,
  bg = '#2a2d33',
  plateBg = '#f4f4f4',
  fg = '#111',
  font = '800 130px "JetBrains Mono"',
  plateW = 640,
  blur = 0,
  noise = 0,
}: Scene) {
  const W = 1000
  const H = 290
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const x = c.getContext('2d')!
  x.fillStyle = bg
  x.fillRect(0, 0, W, H)
  const g = x.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, 'rgba(255,255,255,.08)')
  g.addColorStop(1, 'rgba(0,0,0,.25)')
  x.fillStyle = g
  x.fillRect(0, 0, W, H)
  const px = (W - plateW) / 2
  const py = 70
  const ph = 150
  x.fillStyle = plateBg
  x.fillRect(px, py, plateW, ph)
  x.strokeStyle = '#222'
  x.lineWidth = 4
  x.strokeRect(px + 4, py + 4, plateW - 8, ph - 8)
  let tx = px + 20
  if (band) {
    x.fillStyle = '#0b3da8'
    x.fillRect(px + 4, py + 4, 64, ph - 8)
    x.fillStyle = '#fc0'
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.28
      x.fillRect(px + 36 + Math.cos(a) * 18, py + 30 + Math.sin(a) * 18, 5, 5)
    }
    x.fillStyle = '#fff'
    x.font = 'bold 36px Arial'
    x.fillText('S', px + 26, py + ph - 22)
    tx = px + 80
  }
  x.fillStyle = fg
  x.font = font
  const mw = x.measureText(text).width
  const maxW = plateW - (tx - px) - 20
  x.save()
  x.translate(tx, py + ph * 0.72)
  if (mw > maxW) x.scale(maxW / mw, 1)
  x.fillText(text, 0, 0)
  x.restore()
  if (blur) {
    const t = document.createElement('canvas')
    t.width = W
    t.height = H
    const tc = t.getContext('2d')!
    tc.filter = `blur(${blur}px)`
    tc.drawImage(c, 0, 0)
    x.clearRect(0, 0, W, H)
    x.drawImage(t, 0, 0)
  }
  if (noise) {
    const id = x.getImageData(0, 0, W, H)
    for (let i = 0; i < id.data.length; i += 4) {
      const n = (Math.random() - 0.5) * noise
      id.data[i] += n
      id.data[i + 1] += n
      id.data[i + 2] += n
    }
    x.putImageData(id, 0, 0)
  }
  return c
}

/** Samma ordning som useAutoScan: normal polaritet först, sedan inverterad. */
export async function readLikeScanner(c: HTMLCanvasElement) {
  const crop = { sx: 0, sy: 0, sw: c.width, sh: c.height }
  const out: string[] = []
  let prep = prepareLine(c, crop, document.createElement('canvas'))
  if (!prep) return 'skip (ingen kontrast)'
  let r = await recognizeLine(prep)
  let v = interpretLine(r)
  out.push(`n:${r.text.trim()}/${Math.round(r.confidence)}→${v?.value ?? null}`)
  if (!v) {
    prep = prepareLine(c, crop, document.createElement('canvas'), true)
    if (prep) {
      r = await recognizeLine(prep)
      v = interpretLine(r)
      out.push(`i:${r.text.trim()}/${Math.round(r.confidence)}→${v?.value ?? null}`)
    }
  }
  return out.join(' | ')
}

const CONT = { bg: '#1b3a6b', plateBg: '#1b3a6b', fg: '#fff', plateW: 900, font: '800 110px "JetBrains Mono"' }

export const CASES: Record<string, Scene> = {
  'band mörk bil TUU66H': { text: 'TUU66H', band: true },
  'band ljus bil XYB91M': { text: 'XYB91M', band: true, bg: '#d8dbe0' },
  'band HLJ57W': { text: 'HLJ57W', band: true },
  'band YEU061': { text: 'YEU061', band: true },
  'band KNP966': { text: 'KNP966', band: true },
  'band YTB20D': { text: 'YTB20D', band: true },
  'band TCP769 brus+blur': { text: 'TCP769', band: true, blur: 1.2, noise: 40 },
  FL4199: { text: 'FL4199' },
  'BH7747 gul': { text: 'BH7747', plateBg: '#f5c400' },
  TR8647: { text: 'TR8647' },
  '494YNM': { text: '494YNM' },
  ROS89: { text: 'ROS89' },
  'container SEGU4065098': { text: 'SEGU4065098', ...CONT },
  'container TCLU5157412 röd': { text: 'TCLU5157412', ...CONT, bg: '#8a1c1c', plateBg: '#8a1c1c', fg: '#f2f2f2' },
  'container BMOU5965374 brus': { text: 'BMOU5965374', ...CONT, bg: '#2d5d2d', plateBg: '#2d5d2d', fg: '#eee', noise: 50 },
}

export async function runHarness() {
  await initOcr()
  await document.fonts.load('800 90px "JetBrains Mono"')
  const res: Record<string, string> = {}
  for (const [k, v] of Object.entries(CASES)) {
    const t0 = performance.now()
    res[k] = `${await readLikeScanner(drawScene(v))}  [${Math.round(performance.now() - t0)} ms]`
  }
  return res
}

interface ContainerScene {
  parts: string[] // en rad per element, t.ex. ['SEGU 406509 8'] eller ['SEGU', '406509 8']
  bg?: string
  fg?: string
  ribs?: boolean
  noise?: number
}

/** Containerdörr: färgad korrugerad plåt (lodräta ränder) med vit text i en eller två rader. */
export function drawContainer({ parts, bg = '#1b3a6b', fg = '#f2f2f2', ribs = true, noise = 20 }: ContainerScene) {
  const W = 1000
  const H = 435
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const x = c.getContext('2d')!
  x.fillStyle = bg
  x.fillRect(0, 0, W, H)
  if (ribs) {
    for (let i = 0; i < W; i += 30) {
      x.fillStyle = 'rgba(0,0,0,.28)'
      x.fillRect(i, 0, 14, H)
      x.fillStyle = 'rgba(255,255,255,.10)'
      x.fillRect(i + 14, 0, 6, H)
    }
  }
  x.fillStyle = fg
  x.font = '800 110px "JetBrains Mono"'
  const rowH = H / (parts.length + 1)
  parts.forEach((t, i) => {
    const mw = x.measureText(t).width
    x.save()
    x.translate(60, rowH * (i + 1) + 40)
    if (mw > W - 120) x.scale((W - 120) / mw, 1)
    x.fillText(t, 0, 0)
    x.restore()
  })
  if (noise) {
    const id = x.getImageData(0, 0, W, H)
    for (let i = 0; i < id.data.length; i += 4) {
      const n = (Math.random() - 0.5) * noise
      id.data[i] += n
      id.data[i + 1] += n
      id.data[i + 2] += n
    }
    x.putImageData(id, 0, 0)
  }
  return c
}

/** Samma ordning som containerläget i useAutoScan (lokal del). */
export async function readContainerLikeScanner(c: HTMLCanvasElement) {
  const crop = { sx: 0, sy: 0, sw: c.width, sh: c.height }
  const out: string[] = []
  for (const invert of [false, true]) {
    const prep = prepareLine(c, crop, document.createElement('canvas'), invert, { outH: 220, flatten: true })
    if (!prep) continue
    const r = await recognizeBlock(prep)
    const f = findContainers(r.text)[0]
    out.push(`${invert ? 'i' : 'n'}:"${r.text.trim().replace(/\n/g, '⏎')}"→${f?.value ?? null}`)
    if (f) break
  }
  return out.join(' | ')
}

export const CONTAINER_CASES: Record<string, ContainerScene> = {
  'en rad, ränder': { parts: ['SEGU 406509 8'] },
  'två rader, ränder': { parts: ['SEGU', '406509 8'] },
  'TCLU röd, ränder': { parts: ['TCLU 515741 2'], bg: '#8a1c1c' },
  'BMOU grön, tre delar': { parts: ['BMOU', '596537', '4'], bg: '#2d5d2d' },
  'SEGU5986306 grå utan ränder': { parts: ['SEGU 598630 6'], bg: '#5a5f66', ribs: false },
}

export async function runContainerHarness() {
  await initOcr()
  await document.fonts.load('800 90px "JetBrains Mono"')
  const res: Record<string, string> = {}
  for (const [k, v] of Object.entries(CONTAINER_CASES)) {
    const t0 = performance.now()
    res[k] = `${await readContainerLikeScanner(drawContainer(v))}  [${Math.round(performance.now() - t0)} ms]`
  }
  return res
}

// ---------------------------------------------------------------------------
// Papperslista: syntetiskt "mobilfoto" av en lång lista (ojämnt ljus, skugga, lätt skev, oskarp, brus)
// ---------------------------------------------------------------------------

function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

export function makePlates(n: number, seed = 7): string[] {
  const r = rng(seed)
  const L = 'ABCDEFGHJKLMNPRSTUVWXYZ'
  const pick = (s: string) => s[Math.floor(r() * s.length)]
  const out = new Set<string>()
  while (out.size < n) {
    const t = r()
    if (t < 0.8) out.add(pick(L) + pick(L) + pick(L) + String(100 + Math.floor(r() * 899)))
    else if (t < 0.9) out.add(pick(L) + pick(L) + pick(L) + String(10 + Math.floor(r() * 89)) + pick(L))
    else out.add(pick(L) + pick(L) + String(1000 + Math.floor(r() * 8999)))
  }
  return [...out]
}

export async function drawPaperPhoto(plates: string[], opts: { W?: number; H?: number; cols?: number; blur?: number; rot?: number } = {}) {
  const { W = 3024, H = 4032, cols = 3, blur = 1.4, rot = 1.2 } = opts
  await document.fonts.load('600 40px Arial')
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const x = c.getContext('2d')!
  // bord
  x.fillStyle = '#6b5a45'
  x.fillRect(0, 0, W, H)
  // papper (roterat)
  x.save()
  x.translate(W / 2, H / 2)
  x.rotate((rot * Math.PI) / 180)
  const pw = W * 0.9
  const ph = H * 0.94
  x.fillStyle = '#f7f6f1'
  x.fillRect(-pw / 2, -ph / 2, pw, ph)
  x.fillStyle = '#111'
  x.font = '700 64px Arial'
  x.fillText('Incheckade trailers – Elgiganten Jönköping', -pw / 2 + 80, -ph / 2 + 130)
  x.font = '38px Arial'
  x.fillText('Utskrivet 2026-12-03 22:05      Sida 1 av 1', -pw / 2 + 80, -ph / 2 + 200)
  const perCol = Math.ceil(plates.length / cols)
  const colW = (pw - 160) / cols
  const rowH = Math.min(78, (ph - 380) / perCol)
  plates.forEach((p, i) => {
    const col = Math.floor(i / perCol)
    const row = i % perCol
    const px = -pw / 2 + 80 + col * colW
    const py = -ph / 2 + 330 + row * rowH
    x.font = '600 46px Arial'
    const shown = /^[A-Z]{3}\d/.test(p) ? p.slice(0, 3) + ' ' + p.slice(3) : p
    x.fillText(shown, px, py)
    x.font = '30px Arial'
    x.fillStyle = '#444'
    x.fillText(`12-0${1 + (i % 3)}`, px + 230, py)
    x.fillStyle = '#111'
  })
  x.restore()
  // ojämnt ljus + skugga
  const g = x.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, 'rgba(255,255,230,0.18)')
  g.addColorStop(0.55, 'rgba(0,0,0,0.0)')
  g.addColorStop(1, 'rgba(0,0,0,0.45)')
  x.fillStyle = g
  x.fillRect(0, 0, W, H)
  const sh = x.createLinearGradient(0, H * 0.4, 0, H * 0.55)
  sh.addColorStop(0, 'rgba(0,0,0,0)')
  sh.addColorStop(0.5, 'rgba(0,0,0,0.22)')
  sh.addColorStop(1, 'rgba(0,0,0,0)')
  x.fillStyle = sh
  x.fillRect(0, 0, W, H)
  // oskärpa + brus
  const t = document.createElement('canvas')
  t.width = W
  t.height = H
  const tc = t.getContext('2d')!
  tc.filter = `blur(${blur}px)`
  tc.drawImage(c, 0, 0)
  const id = tc.getImageData(0, 0, W, H)
  const r = rng(3)
  for (let i = 0; i < id.data.length; i += 4) {
    const n = (r() - 0.5) * 30
    id.data[i] += n
    id.data[i + 1] += n
    id.data[i + 2] += n
  }
  tc.putImageData(id, 0, 0)
  return t
}

/** Efterbildning av webbtools-utskriften: Registrerad, Uppdaterad, Ankom med (id), Trailerno, Val. Små tecken, många rader. */
export async function drawWebbtoolsPhoto(plates: string[], opts: { W?: number; H?: number; blur?: number; rot?: number } = {}) {
  const { W = 3024, H = 4032, blur = 1.3, rot = 1.0 } = opts
  await document.fonts.load('600 30px Arial')
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const x = c.getContext('2d')!
  x.fillStyle = '#7a6a55'
  x.fillRect(0, 0, W, H)
  x.save()
  x.translate(W / 2, H / 2)
  x.rotate((rot * Math.PI) / 180)
  const pw = W * 0.88
  const ph = H * 0.95
  x.fillStyle = '#f5f5f2'
  x.fillRect(-pw / 2, -ph / 2, pw, ph)
  x.fillStyle = '#111'
  const L = -pw / 2 + 60
  const col = [0, 0.23, 0.47, 0.6, 0.86].map((f) => L + f * (pw - 120))
  x.font = '700 28px Arial'
  ;['Registrerad', 'Uppdaterad', 'Ankom med', 'Trailerno', 'Val'].forEach((t, i) => x.fillText(t, col[i], -ph / 2 + 120))
  const rowH = Math.min(58, (ph - 260) / plates.length)
  const r = rng(5)
  plates.forEach((p, i) => {
    const y = -ph / 2 + 190 + i * rowH
    const d = (n: number) => `2026-11-${20 + (n % 9)} ${String(r() * 24 | 0).padStart(2, '0')}:${String(r() * 60 | 0).padStart(2, '0')}:${String(r() * 60 | 0).padStart(2, '0')}`
    x.font = '500 27px Arial'
    x.fillText(d(i), col[0], y)
    x.fillText(d(i + 3), col[1], y)
    x.fillText(String(429850 + i * 3), col[2], y)
    x.font = '600 29px Arial'
    x.fillText(p, col[3], y)
  })
  x.restore()
  const g = x.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, 'rgba(255,255,230,0.15)')
  g.addColorStop(1, 'rgba(0,0,0,0.4)')
  x.fillStyle = g
  x.fillRect(0, 0, W, H)
  const t = document.createElement('canvas')
  t.width = W
  t.height = H
  const tc = t.getContext('2d')!
  tc.filter = `blur(${blur}px)`
  tc.drawImage(c, 0, 0)
  const id = tc.getImageData(0, 0, W, H)
  const rr = rng(9)
  for (let i = 0; i < id.data.length; i += 4) {
    const n = (rr() - 0.5) * 26
    id.data[i] += n
    id.data[i + 1] += n
    id.data[i + 2] += n
  }
  tc.putImageData(id, 0, 0)
  return t
}
