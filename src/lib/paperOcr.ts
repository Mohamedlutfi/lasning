import { extractTrailerColumn, type BandLines } from './paperColumn'
import { initOcr, pageBands, recognizePage } from './ocr'
import { decodeImage } from './rawPreview'

/**
 * Små tecken på långa listor kräver uppskalning: på en efterbildning av webbtools-utskriften (55 rader) gav 4500 px bredd
 * 93 % rätt, mot 75 % utan uppskalning. Skärpning hjälpte inte.
 */
const PAGE_OPTS = { maxW: 4500, upscale: true, bandH: 1400, overlap: 240 }

export interface PaperScan {
  plates: string[]
  /** Antal nummer per bild, i samma ordning som filerna. */
  perImage: number[]
  /** Hur varje bild lästes: kolumnen Trailerno (rubrik hittades) eller hela sidans text. */
  modes: ('column' | 'page')[]
}

/**
 * OCR av en eller flera bilder på papperslistan. Varje bild delas i överlappande band som läses för sig
 * (stora sidor tappar annars rader). onProgress anropas före varje band.
 */
export async function readPaperImages(files: File[], onProgress: (i: number, n: number, part: number, parts: number) => void): Promise<PaperScan> {
  await initOcr()
  const all: string[] = []
  const perImage: number[] = []
  const modes: ('column' | 'page')[] = []
  const work = document.createElement('canvas')
  for (let i = 0; i < files.length; i++) {
    const bmp = await decodeImage(files[i])
    const bands: BandLines[] = []
    try {
      for (const band of pageBands(bmp, bmp.width, bmp.height, work, PAGE_OPTS)) {
        onProgress(i + 1, files.length, band.index, band.total)
        const res = await recognizePage(band.canvas)
        bands.push({ lines: res.lines ?? [], text: res.text })
      }
    } finally {
      bmp.close()
    }
    const r = extractTrailerColumn(bands)
    perImage.push(r.plates.length)
    modes.push(r.mode)
    all.push(...r.plates)
  }
  return { plates: [...new Set(all)], perImage, modes }
}
