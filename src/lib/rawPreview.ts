/**
 * Webbläsare kan inte öppna RAW-bilder (DNG m.fl.), men filen innehåller nästan alltid en eller flera
 * inbäddade JPEG-bilder (förhandsvisningar). Här plockas de ut, så att en RAW-bild på papperslistan kan läsas.
 */

const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4 }

const isJpegAt = (b: Uint8Array, i: number) => b[i] === 0xff && b[i + 1] === 0xd8 && b[i + 2] === 0xff

/** Rena JPEG-kandidater ur en TIFF-baserad fil (DNG, CR2, NEF, ARW …), största först. */
export function extractJpegCandidates(data: ArrayBuffer): Uint8Array[] {
  const bytes = new Uint8Array(data)
  const out: { start: number; end: number }[] = []
  const seen = new Set<string>()
  const add = (start: number, end: number) => {
    if (start < 0 || end > bytes.length || end - start < 4000 || !isJpegAt(bytes, start)) return
    const key = `${start}:${end}`
    if (!seen.has(key)) {
      seen.add(key)
      out.push({ start, end })
    }
  }

  // 1) Följ TIFF-strukturen: IFD-kedjor och SubIFD:er, och leta efter JPEG-data.
  if (bytes.length > 16 && ((bytes[0] === 0x49 && bytes[1] === 0x49) || (bytes[0] === 0x4d && bytes[1] === 0x4d))) {
    const dv = new DataView(data)
    const le = bytes[0] === 0x49
    const u16 = (o: number) => dv.getUint16(o, le)
    const u32 = (o: number) => dv.getUint32(o, le)
    const visited = new Set<number>()

    const readValues = (type: number, count: number, valueOff: number): number[] => {
      const size = TYPE_SIZE[type] ?? 0
      if (!size || count > 4096) return []
      const base = size * count <= 4 ? valueOff : u32(valueOff)
      const vals: number[] = []
      for (let i = 0; i < count; i++) {
        const o = base + i * size
        if (o + size > bytes.length) break
        vals.push(size === 2 ? u16(o) : size === 4 ? u32(o) : bytes[o])
      }
      return vals
    }

    const walk = (ifd: number, depth: number) => {
      if (depth > 6 || ifd < 8 || ifd + 2 > bytes.length || visited.has(ifd)) return
      visited.add(ifd)
      const n = u16(ifd)
      if (n > 512) return
      let jpegOff: number | undefined
      let jpegLen: number | undefined
      let strips: number[] = []
      let counts: number[] = []
      let compression = 0
      for (let i = 0; i < n; i++) {
        const e = ifd + 2 + i * 12
        if (e + 12 > bytes.length) return
        const tag = u16(e)
        const type = u16(e + 2)
        const count = u32(e + 4)
        const vals = () => readValues(type, count, e + 8)
        if (tag === 0x201) jpegOff = vals()[0]
        else if (tag === 0x202) jpegLen = vals()[0]
        else if (tag === 0x103) compression = vals()[0]
        else if (tag === 0x111) strips = vals()
        else if (tag === 0x117) counts = vals()
        else if (tag === 0x14a) for (const sub of vals()) walk(sub, depth + 1)
      }
      if (jpegOff !== undefined && jpegLen !== undefined) add(jpegOff, jpegOff + jpegLen)
      if ((compression === 7 || compression === 6) && strips.length === 1 && counts.length === 1) add(strips[0], strips[0] + counts[0])
      const next = ifd + 2 + n * 12
      if (next + 4 <= bytes.length) walk(u32(next), depth)
    }
    walk(u32(4), 0)
  }

  // 2) Reserv: sök efter JPEG-starter i hela filen (fungerar även när strukturen är ovanlig).
  if (out.length === 0) {
    const starts: number[] = []
    for (let i = 0; i + 3 < bytes.length; i++) if (isJpegAt(bytes, i)) starts.push(i)
    starts.forEach((s, k) => add(s, starts[k + 1] ?? bytes.length))
  }

  return out.sort((a, b) => b.end - b.start - (a.end - a.start)).map((c) => bytes.subarray(c.start, c.end))
}

export const looksLikeRaw = (file: File) => /\.(dng|cr2|cr3|nef|arw|orf|rw2|raf)$/i.test(file.name) || /x-adobe-dng|x-raw/i.test(file.type)

/**
 * Öppnar en bildfil som bitmap. Vanliga format direkt; RAW via den största inbyggda JPEG:en som går att avkoda.
 * Kastar ett fel med begripligt meddelande om formatet inte stöds.
 */
export async function decodeImage(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file)
  } catch (first) {
    const data = await file.arrayBuffer()
    for (const jpeg of extractJpegCandidates(data).slice(0, 8)) {
      try {
        const bmp = await createImageBitmap(new Blob([jpeg as BlobPart], { type: 'image/jpeg' }))
        if (bmp.width >= 600) return bmp
        bmp.close()
      } catch {
        /* nästa kandidat */
      }
    }
    throw new Error(looksLikeRaw(file) ? 'raw-no-preview' : `unsupported-image: ${(first as Error)?.message ?? first}`)
  }
}
