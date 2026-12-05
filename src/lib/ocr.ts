/**
 * OCR i webbläsaren med tesseract.js. Alla filer (worker, wasm, språkdata) ligger
 * lokalt under /tesseract/ så att det fungerar offline. En enda worker; anrop köas
 * så att bara en OCR körs åt gången.
 */
import { createWorker, PSM, type Worker } from 'tesseract.js'
import { normalize, resolvePlate, type ResolvedPlate } from './plates'

const WHITELIST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
/** Under detta räknas en avläsning inte. */
export const MIN_CONFIDENCE = 60

let workerPromise: Promise<Worker> | null = null
let currentPsm = ''
let currentWhitelist = WHITELIST
let queue: Promise<unknown> = Promise.resolve()

export function initOcr(): Promise<void> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const root = new URL(`${import.meta.env.BASE_URL}tesseract`, location.href).href
      const worker = await createWorker('eng', 1, {
        workerPath: `${root}/worker.min.js`,
        corePath: root,
        langPath: root,
        // Samma-origin-worker (inte blob:) så att service workern kan servera den offline.
        workerBlobURL: false,
      })
      await worker.setParameters({
        tessedit_char_whitelist: WHITELIST,
        tessedit_pageseg_mode: PSM.SINGLE_LINE,
        user_defined_dpi: '300',
      })
      currentPsm = PSM.SINGLE_LINE
      return worker
    })()
    workerPromise.catch(() => {
      workerPromise = null // tillåt nytt försök
    })
  }
  return workerPromise.then(() => undefined)
}

function run<T>(psm: string, canvas: HTMLCanvasElement, whitelist = WHITELIST): Promise<T> {
  const job = queue.then(async () => {
    const worker = await (initOcr().then(() => workerPromise!))
    if (currentPsm !== psm) {
      await worker.setParameters({ tessedit_pageseg_mode: psm as any })
      currentPsm = psm
    }
    if (currentWhitelist !== whitelist) {
      await worker.setParameters({ tessedit_char_whitelist: whitelist })
      currentWhitelist = whitelist
    }
    // Rad-/sidkonfidensen i tesseract blir ofta 0 trots säkra tecken (whitelist) – räkna på tecknen i stället.
    const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true } as any)
    const conf: number[] = []
    const lines: OcrWord[][] = []
    for (const b of data.blocks ?? [])
      for (const p of b.paragraphs)
        for (const l of p.lines) {
          lines.push(l.words.map((wd: any) => ({ text: String(wd.text ?? ''), x0: wd.bbox.x0, x1: wd.bbox.x1, y0: wd.bbox.y0, y1: wd.bbox.y1 })))
          for (const wd of l.words) for (const sy of wd.symbols ?? []) conf.push(sy.confidence)
        }
    const confidence = conf.length ? conf.reduce((a, b) => a + b, 0) / conf.length : (data.confidence ?? 0)
    return { text: data.text ?? '', confidence, lines } as T
  })
  queue = job.catch(() => undefined)
  return job
}

/** Ett ord med position i bilden (pixlar). */
export interface OcrWord {
  text: string
  x0: number
  x1: number
  y0: number
  y1: number
}

export interface OcrLine {
  text: string
  confidence: number
  /** Rader med ord och positioner (bara från blockläsning). */
  lines?: OcrWord[][]
}

/** En rad text (PSM 7) – används av kameraläget. */
export const recognizeLine = (canvas: HTMLCanvasElement) => run<OcrLine>(PSM.SINGLE_LINE, canvas)
/**
 * Papperssida (PSM 6). Mellanrum och bindestreck får vara med, annars klistras kolumner ihop
 * ("ABC 123" + datum "12-01" blir "ABC1231201").
 */
export const recognizePage = (canvas: HTMLCanvasElement) => run<OcrLine>(PSM.SINGLE_BLOCK, canvas, `${WHITELIST} -`)
/** Ett textblock med flera rader (PSM 6) – containernummer i containerläget. */
export const recognizeBlock = (canvas: HTMLCanvasElement) => run<OcrLine>(PSM.SINGLE_BLOCK, canvas)
/** Spridd text (PSM 11) – används för fotade skyltar. */
export const recognizeSparse = (canvas: HTMLCanvasElement) => run<OcrLine>(PSM.SPARSE_TEXT, canvas)

/** Tolkar OCR-text från kameraläget till ett nummer (eller null). */
export function interpretLine(r: OcrLine): ResolvedPlate | null {
  if (r.confidence < MIN_CONFIDENCE) return null
  return resolvePlate(r.text, { strict: true, stripBand: true })
}

/** Hittar alla tänkbara nummer i spridd text (ord, och sammanslagna grannord som "ABC 123"). */
export function candidatesFromText(text: string): ResolvedPlate[] {
  const tokens = text.split(/\s+/).map(normalize).filter(Boolean)
  const found = new Map<string, ResolvedPlate>()
  const tryAdd = (s: string) => {
    const r = resolvePlate(s, { strict: true, stripBand: true })
    if (r && !found.has(r.value)) found.set(r.value, r)
  }
  for (let i = 0; i < tokens.length; i++) {
    tryAdd(tokens[i])
    if (tokens[i + 1]) tryAdd(tokens[i] + tokens[i + 1])
    if (tokens[i + 2]) tryAdd(tokens[i] + tokens[i + 1] + tokens[i + 2])
  }
  return [...found.values()]
}

// ---------------------------------------------------------------------------
// Bildförbehandling
// ---------------------------------------------------------------------------

export interface CropRect {
  sx: number
  sy: number
  sw: number
  sh: number
}

/** Gråskala + kontrasthöjning (percentilsträckning), ev. inverterad. Returnerar kontrastspannet. */
function enhance(img: ImageData, invert: boolean): { range: number } {
  const d = img.data
  const n = d.length / 4
  const hist = new Uint32Array(256)
  for (let i = 0; i < n; i++) {
    const g = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8
    d[i * 4] = g
    hist[g]++
  }
  const pct = (p: number) => {
    let acc = 0
    const target = n * p
    for (let v = 0; v < 256; v++) {
      acc += hist[v]
      if (acc >= target) return v
    }
    return 255
  }
  const lo = pct(0.02)
  const hi = pct(0.98)
  const range = hi - lo
  if (range < 8) return { range }
  const scale = 255 / range
  for (let i = 0; i < n; i++) {
    let g = Math.max(0, Math.min(255, (d[i * 4] - lo) * scale))
    if (invert) g = 255 - g
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g
    d[i * 4 + 3] = 255
  }
  return { range }
}

/**
 * Korrugerad plåt (containerdörrar) ger lodräta ränder som bryter tecknen. Per kolumn är
 * medianen bakgrunden (text täcker mindre än hälften), så dra bort den: ränderna försvinner.
 */
export function flattenColumns(img: ImageData) {
  const { width: w, height: h, data: d } = img
  const gray = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) gray[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8
  const col = new Uint8Array(h)
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) col[y] = gray[y * w + x]
    const med = [...col].sort((a, b) => a - b)[h >> 1]
    for (let y = 0; y < h; y++) {
      const v = Math.max(0, Math.min(255, gray[y * w + x] - med + 128))
      const i = (y * w + x) * 4
      d[i] = d[i + 1] = d[i + 2] = v
    }
  }
}

/**
 * Tesseract tappar texten om raden innehåller stora svarta block – t.ex. det blå EU-fältet
 * på svenska skyltar, mörk karosseri eller skyltens kantlinje. Vi hittar sammanhängande
 * mörka områden och målar bort dem som aldrig kan vara tecken:
 *   - bredare än 1,3 x radhöjden (karosseri, kantlinje, flera tecken i ett)
 *   - breda, nästan helt fyllda block (EU-fältet); tecken har öppna ytor och fyller < ~60 %
 */
export function clearDarkBlocks(img: ImageData) {
  const { width: w, height: h, data: d } = img
  const n = w * h
  const labels = new Int32Array(n) // 0 = obesökt
  const stack = new Int32Array(n)
  const remove: boolean[] = [false]
  let next = 0

  for (let start = 0; start < n; start++) {
    if (labels[start] || d[start * 4] >= 110) continue
    next++
    let sp = 0
    let minX = w
    let maxX = 0
    let minY = h
    let maxY = 0
    let count = 0
    stack[sp++] = start
    labels[start] = next
    while (sp) {
      const i = stack[--sp]
      const x = i % w
      const y = (i - x) / w
      count++
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      const push = (j: number) => {
        if (!labels[j] && d[j * 4] < 110) {
          labels[j] = next
          stack[sp++] = j
        }
      }
      if (x > 0) push(i - 1)
      if (x < w - 1) push(i + 1)
      if (y > 0) push(i - w)
      if (y < h - 1) push(i + w)
    }
    const bw = maxX - minX + 1
    const bh = maxY - minY + 1
    const fill = count / (bw * bh)
    remove[next] = bw > h * 1.3 || (bw >= h * 0.28 && bh >= h * 0.4 && fill >= 0.66)
  }

  for (let i = 0; i < n; i++) {
    const l = labels[i]
    if (l && remove[l]) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255
  }
}

/**
 * Beskär ramen ur videon, skalar till ca 110 px höjd, gråskala + kontrast, vit marginal.
 * `invert` för ljus text på mörk botten (t.ex. vita containernummer).
 * Returnerar null om bilden saknar kontrast (inget i ramen) – då hoppas OCR över.
 */
export function prepareLine(
  source: CanvasImageSource,
  crop: CropRect,
  canvas: HTMLCanvasElement,
  invert = false,
  opts: { outH?: number; outW?: number; flatten?: boolean } = {},
): HTMLCanvasElement | null {
  const aspect = crop.sw / crop.sh
  // Stående utsnitt (vertikalt containernummer): fast bredd så att tecknen blir stora nog att läsa.
  const outW = opts.outW ?? Math.max(40, Math.round(aspect * (opts.outH ?? 110)))
  const outH = opts.outW ? Math.max(40, Math.round(opts.outW / aspect)) : (opts.outH ?? 110)
  const margin = 14
  canvas.width = outW + margin * 2
  canvas.height = outH + margin * 2
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, margin, margin, outW, outH)
  const img = ctx.getImageData(margin, margin, outW, outH)
  if (opts.flatten) flattenColumns(img)
  const { range } = enhance(img, invert)
  if (range < 45) return null
  clearDarkBlocks(img)
  ctx.putImageData(img, margin, margin)
  return canvas
}

/** Vrider en canvas 90° (dir 1 = medurs, -1 = moturs) till `dst`. Liggande text blir stående och tvärtom. */
export function rotateCanvas(src: HTMLCanvasElement, dst: HTMLCanvasElement, dir: 1 | -1): HTMLCanvasElement {
  dst.width = src.height
  dst.height = src.width
  const ctx = dst.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, dst.width, dst.height)
  ctx.translate(dst.width / 2, dst.height / 2)
  ctx.rotate((dir * Math.PI) / 2)
  ctx.drawImage(src, -src.width / 2, -src.height / 2)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  return dst
}

/**
 * Papperslista: skalar ner till max `maxW` px bredd, gråskala och kontrasthöjning. Hela sidan går sedan
 * till OCR i blockläge (PSM 6), inte radläge.
 */
export function preparePage(source: CanvasImageSource, w: number, h: number, canvas: HTMLCanvasElement, maxW = 1800): HTMLCanvasElement {
  const k = Math.min(1, maxW / w)
  canvas.width = Math.round(w * k)
  canvas.height = Math.round(h * k)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  enhance(img, false)
  ctx.putImageData(img, 0, 0)
  return canvas
}

/**
 * Jämnar ut ojämnt ljus (skuggor, gradient) på ett mobilfoto av ett papper: bakgrunden uppskattas som största
 * ljusvärdet i varje block (papperet), jämnas ut och bilden delas med den. Text blir mörk på jämnt vitt.
 */
export function flattenIllumination(img: ImageData, block = 40) {
  const { width: w, height: h, data: d } = img
  const gw = Math.max(2, Math.ceil(w / block))
  const gh = Math.max(2, Math.ceil(h / block))
  const gray = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) gray[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8
  // Bakgrund per block = högsta ljusvärdet (ca 90:e percentilen vore robustare, men max räcker när blocken är större än tecknen)
  let bg = new Float32Array(gw * gh)
  for (let by = 0; by < gh; by++)
    for (let bx = 0; bx < gw; bx++) {
      let m = 0
      const y1 = Math.min(h, (by + 1) * block)
      const x1 = Math.min(w, (bx + 1) * block)
      for (let y = by * block; y < y1; y++) for (let x = bx * block; x < x1; x++) if (gray[y * w + x] > m) m = gray[y * w + x]
      bg[by * gw + bx] = m
    }
  // Mjuka upp (3 x 3 medel, två varv) så att enstaka mörka block inte drar ner bakgrunden
  for (let pass = 0; pass < 2; pass++) {
    const nb = new Float32Array(bg.length)
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++) {
        let sum = 0
        let cnt = 0
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const yy = y + dy
            const xx = x + dx
            if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) {
              sum += bg[yy * gw + xx]
              cnt++
            }
          }
        nb[y * gw + x] = sum / cnt
      }
    bg = nb
  }
  for (let y = 0; y < h; y++) {
    const fy = Math.min(gh - 1, Math.max(0, (y + 0.5) / block - 0.5))
    const y0 = Math.floor(fy)
    const y1 = Math.min(gh - 1, y0 + 1)
    const ty = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) / block - 0.5))
      const x0 = Math.floor(fx)
      const x1 = Math.min(gw - 1, x0 + 1)
      const tx = fx - x0
      const b = (bg[y0 * gw + x0] * (1 - tx) + bg[y0 * gw + x1] * tx) * (1 - ty) + (bg[y1 * gw + x0] * (1 - tx) + bg[y1 * gw + x1] * tx) * ty
      const v = Math.max(0, Math.min(255, (gray[y * w + x] * 255) / Math.max(40, b)))
      const i = (y * w + x) * 4
      d[i] = d[i + 1] = d[i + 2] = v
      d[i + 3] = 255
    }
  }
}

export interface PageBand {
  /** 1-baserat bandnummer. */
  index: number
  total: number
  canvas: HTMLCanvasElement
}

/**
 * Delar en papperssida i överlappande band med hög upplösning (max `maxW` px bred), jämnar ut ljuset och
 * förstärker kontrasten. Tesseract tappar rader på stora sidor, så varje band läses för sig (PSM 6).
 */
export function* pageBands(
  source: CanvasImageSource,
  w: number,
  h: number,
  canvas: HTMLCanvasElement,
  opts: { maxW?: number; bandH?: number; overlap?: number; upscale?: boolean } = {},
): Generator<PageBand> {
  const { maxW = 2600, bandH = 1000, overlap = 180, upscale = false } = opts
  const k = upscale ? maxW / w : Math.min(1, maxW / w)
  const W = Math.round(w * k)
  const H = Math.round(h * k)
  const full = document.createElement('canvas')
  full.width = W
  full.height = H
  const fctx = full.getContext('2d', { willReadFrequently: true })!
  fctx.imageSmoothingQuality = 'high'
  fctx.drawImage(source, 0, 0, W, H)

  const starts: [number, number][] = []
  for (let y = 0; ; y += bandH - overlap) {
    const bh = Math.min(bandH, H - y)
    starts.push([y, bh])
    if (y + bh >= H) break
  }
  for (let i = 0; i < starts.length; i++) {
    const [y, bh] = starts[i]
    const img = fctx.getImageData(0, y, W, bh)
    flattenIllumination(img)
    enhance(img, false)
    canvas.width = W
    canvas.height = bh
    canvas.getContext('2d')!.putImageData(img, 0, 0)
    yield { index: i + 1, total: starts.length, canvas }
  }
}

/** För fotade skyltar: nedskalad hel bild med gråskala + kontrast. */
export function prepareFull(source: CanvasImageSource, w: number, h: number, canvas: HTMLCanvasElement): HTMLCanvasElement {
  const maxSide = 1600
  const k = Math.min(1, maxSide / Math.max(w, h))
  canvas.width = Math.round(w * k)
  canvas.height = Math.round(h * k)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  enhance(img, false)
  ctx.putImageData(img, 0, 0)
  return canvas
}

/**
 * Mappar ramens skärmposition till pixlar i videon, med hänsyn till object-fit: cover
 * (videon skalas och beskärs så att ramen inte ligger linjärt mot videoytan).
 */
export function frameToVideoCrop(video: HTMLVideoElement, container: DOMRect, frame: DOMRect, pad = 0): CropRect | null {
  const vw = video.videoWidth
  const vh = video.videoHeight
  if (!vw || !vh) return null
  const s = Math.max(container.width / vw, container.height / vh)
  const ox = (container.width - vw * s) / 2
  const oy = (container.height - vh * s) / 2
  // Lite marginal runt ramen så att en skylt som sitter något snett eller nära kanten inte kapas.
  let sw = (frame.width / s) * (1 + pad * 2)
  let sh = (frame.height / s) * (1 + pad * 2)
  let sx = (frame.left - container.left - ox) / s - (frame.width / s) * pad
  let sy = (frame.top - container.top - oy) / s - (frame.height / s) * pad
  sx = Math.max(0, sx)
  sy = Math.max(0, sy)
  sw = Math.min(vw - sx, sw)
  sh = Math.min(vh - sy, sh)
  if (sw < 20 || sh < 10) return null
  return { sx, sy, sw, sh }
}


/**
 * Färg-JPEG till AI-tjänsten. Området runt ramen tas med (skyltdetektorer missar ofta när
 * skylten fyller hela bilden), upp till `grow` x ramens storlek åt varje håll, max 1000 px bred.
 */
export function captureJpeg(video: HTMLVideoElement, crop: CropRect, grow = 0.6): Promise<Blob> {
  const mx = crop.sw * grow
  const my = crop.sh * grow
  const sx = Math.max(0, crop.sx - mx)
  const sy = Math.max(0, crop.sy - my)
  const sw = Math.min(video.videoWidth - sx, crop.sw + 2 * mx)
  const sh = Math.min(video.videoHeight - sy, crop.sh + 2 * my)
  const k = Math.min(1, 1000 / sw)
  const c = document.createElement('canvas')
  c.width = Math.round(sw * k)
  c.height = Math.round(sh * k)
  c.getContext('2d')!.drawImage(video, sx, sy, sw, sh, 0, 0, c.width, c.height)
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/jpeg', 0.9))
}

/** Liten gråskale-signatur (24x6) för att märka om bilden i ramen ändrats. */
export function signature(canvas: HTMLCanvasElement): Uint8Array {
  const c = document.createElement('canvas')
  c.width = 24
  c.height = 6
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(canvas, 0, 0, 24, 6)
  const d = ctx.getImageData(0, 0, 24, 6).data
  const out = new Uint8Array(144)
  for (let i = 0; i < 144; i++) out[i] = d[i * 4]
  return out
}

/** Medelavvikelse (0-255) mellan två signaturer. */
export function signatureDiff(a: Uint8Array, b: Uint8Array): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / a.length
}
