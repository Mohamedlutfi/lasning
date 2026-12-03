import { describe, expect, it } from 'vitest'
import { extractJpegCandidates } from './rawPreview'

/** Liten "JPEG": SOI, fyllnad med marker-liknande bytes, EOI. Räcker för att testa utplockningen. */
function fakeJpeg(size: number, fill = 0x11) {
  const a = new Uint8Array(size)
  a.fill(fill)
  a[0] = 0xff
  a[1] = 0xd8
  a[2] = 0xff
  a[3] = 0xe0
  a[size - 2] = 0xff
  a[size - 1] = 0xd9
  return a
}

/** Bygger en minimal liten-endian TIFF (som en DNG): IFD0 med SubIFD som pekar på en JPEG via 0x201/0x202. */
function buildDng(jpeg: Uint8Array, thumb: Uint8Array) {
  const buf = new Uint8Array(100 + thumb.length + jpeg.length + 200)
  const dv = new DataView(buf.buffer)
  buf.set([0x49, 0x49, 0x2a, 0x00])
  dv.setUint32(4, 8, true)
  // IFD0 @8: 1 post (SubIFDs 0x14A, LONG, count 1 -> värde = offset till IFD1), nästa IFD = 0
  const subIfd = 40
  dv.setUint16(8, 1, true)
  dv.setUint16(10, 0x14a, true)
  dv.setUint16(12, 4, true)
  dv.setUint32(14, 1, true)
  dv.setUint32(18, subIfd, true)
  dv.setUint32(22, 0, true)
  // SubIFD @40: JPEGInterchangeFormat (0x201) + Length (0x202)
  const thumbOff = 100
  const jpegOff = 100 + thumb.length
  dv.setUint16(subIfd, 2, true)
  dv.setUint16(subIfd + 2, 0x201, true)
  dv.setUint16(subIfd + 4, 4, true)
  dv.setUint32(subIfd + 6, 1, true)
  dv.setUint32(subIfd + 10, jpegOff, true)
  dv.setUint16(subIfd + 14, 0x202, true)
  dv.setUint16(subIfd + 16, 4, true)
  dv.setUint32(subIfd + 18, 1, true)
  dv.setUint32(subIfd + 22, jpeg.length, true)
  dv.setUint32(subIfd + 26, 0, true)
  buf.set(thumb, thumbOff)
  buf.set(jpeg, jpegOff)
  return buf.buffer
}

describe('extractJpegCandidates', () => {
  it('följer TIFF/SubIFD och hittar den inbäddade JPEG:en', () => {
    const jpeg = fakeJpeg(9000, 0x22)
    const c = extractJpegCandidates(buildDng(jpeg, fakeJpeg(5000)))
    expect(c.length).toBeGreaterThanOrEqual(1)
    expect(c[0].length).toBe(9000)
    expect([...c[0].subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe0])
    expect(c[0][4]).toBe(0x22)
  })

  it('reserv: hittar JPEG i en fil utan känd struktur, största först', () => {
    const junk = new Uint8Array(500).fill(7)
    const small = fakeJpeg(4500)
    const big = fakeJpeg(20000, 0x33)
    const file = new Uint8Array([...junk, ...small, ...junk, ...big])
    const c = extractJpegCandidates(file.buffer)
    expect(c[0].length).toBeGreaterThan(c[c.length - 1].length - 1)
    expect(c.some((x) => x.includes(0x33))).toBe(true)
  })

  it('tom eller trasig fil ger inga kandidater och kraschar inte', () => {
    expect(extractJpegCandidates(new ArrayBuffer(0))).toEqual([])
    expect(extractJpegCandidates(new Uint8Array([0x49, 0x49, 0x2a, 0, 0xff, 0xff, 0xff, 0xff, 1, 2, 3, 4, 5, 6, 7, 8, 9]).buffer)).toEqual([])
  })

  it('ignorerar för små JPEG-bitar (miniatyrer under 4 kB)', () => {
    expect(extractJpegCandidates(buildDng(fakeJpeg(2000), fakeJpeg(1500)))).toEqual([])
  })
})
