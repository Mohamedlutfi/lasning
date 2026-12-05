import { useEffect, useRef } from 'react'
import { AiUnavailable, aiReadPlate, cloudReadText } from './aiOcr'
import {
  captureJpeg,
  frameToVideoCrop,
  initOcr,
  interpretLine,
  prepareLine,
  recognizeBlock,
  recognizeLine,
  recognizeSparse,
  rotateCanvas,
  signature,
  signatureDiff,
} from './ocr'
import { findContainers, resolvePlate, type ResolvedPlate } from './plates'

const INTERVAL_MS = 400
/** Hur ofta moln-tjänsterna får anropas (gratiskvoterna är begränsade). */
const CLOUD_MIN_GAP_MS = 1500
const CLOUD_RETRY_EMPTY_MS = 4000
const CLOUD_REPEAT_MS = 8000
const SCENE_CHANGED = 14

export type ScanMode = 'plate' | 'container'

export interface ReadMeta {
  /** ocr = lokal OCR, ai = Plate Recognizer, cloud = moln-OCR (containrar). */
  source: 'ocr' | 'ai' | 'cloud'
  /** AI:ns träffsäkerhet 0–1. */
  score?: number
}

interface Opts {
  videoRef: React.RefObject<HTMLVideoElement | null>
  containerRef: React.RefObject<HTMLElement | null>
  frameRef: React.RefObject<HTMLElement | null>
  /** True när kameran är live, autoläget är på och inget annat ligger över. */
  active: boolean
  /** plate: en rad, AI läser skyltar. container: flera rader, ränder bort, moln-OCR för containernummer. */
  mode: ScanMode
  /** Plate Recognizer används (bara i plate-läget). */
  ai: boolean
  /** Stående containernummer (tecknen under varandra eller vridna 90°). Bara i container-läget. */
  vertical?: boolean
  /** OCR.space används (bara i container-läget). */
  cloudText: boolean
  onUnavailable: (reason: AiUnavailable['reason'], which: 'plate' | 'text') => void
  /** Kort statustext om senaste moln-anropet (för felsökning i appen). */
  onAiInfo?: (text: string) => void
  onRead: (r: ResolvedPlate | null, meta: ReadMeta) => void
}

/**
 * Kör en OCR i taget, ca var 400 ms, på området inuti ramen.
 * Moln-tjänsterna anropas bara när bilden i ramen ändrats (eller efter en paus) så att gratiskvoterna räcker.
 * Containrar godtas bara med stämmande kontrollsiffra (ISO 6346).
 */
export function useAutoScan({ videoRef, containerRef, frameRef, active, mode, vertical = false, ai, cloudText, onUnavailable, onAiInfo, onRead }: Opts) {
  const onReadRef = useRef(onRead)
  onReadRef.current = onRead
  const onInfoRef = useRef(onAiInfo)
  onInfoRef.current = onAiInfo
  const onUnavailRef = useRef(onUnavailable)
  onUnavailRef.current = onUnavailable

  useEffect(() => {
    if (!active) return
    let stopped = false
    const canvas = document.createElement('canvas')
    const rotated = document.createElement('canvas')
    let lastCloudAt = 0
    let lastCloudFound = false
    let lastSig: Uint8Array | null = null

    /** Är det dags för ett moln-anrop? Bilden ändrad -> snart; oförändrad -> sällan. */
    const cloudDue = (sig: Uint8Array) => {
      const now = performance.now()
      const changed = !lastSig || signatureDiff(sig, lastSig) > SCENE_CHANGED
      const since = now - lastCloudAt
      return changed ? since >= CLOUD_MIN_GAP_MS : since >= (lastCloudFound ? CLOUD_REPEAT_MS : CLOUD_RETRY_EMPTY_MS)
    }
    const markCloud = (sig: Uint8Array) => {
      lastCloudAt = performance.now()
      lastSig = sig
    }
    const info = (t: string) => onInfoRef.current?.(t)

    const tick = async () => {
      const video = videoRef.current
      const container = containerRef.current
      const frame = frameRef.current
      if (!video || !container || !frame || video.readyState < 2) return
      const crop = frameToVideoCrop(video, container.getBoundingClientRect(), frame.getBoundingClientRect())
      const isContainerMode = mode === 'container'
      const prep = (invert: boolean) =>
        crop
          ? isContainerMode
            ? vertical
              ? prepareLine(video, crop, canvas, invert, { outW: 240, flatten: true })
              : prepareLine(video, crop, canvas, invert, { outH: 220, flatten: true })
            : prepareLine(video, crop, canvas, invert)
          : null

      const prepared = prep(false)
      if (!prepared || !crop) return void onReadRef.current(null, { source: 'ocr' })
      const sig = signature(prepared)

      // --- Lokal OCR ---
      let found = null as ResolvedPlate | null
      if (isContainerMode) {
        // Flera rader, kontrollsiffran avgör. Först mörk-på-ljus, sedan ljus-på-mörk (vanligast på containrar).
        if (vertical) {
          // Stående: tecknen under varandra (läs som de är, sedan spritt) eller hela numret vridet 90° åt båda håll.
          const tryVertical = async (c: HTMLCanvasElement) => {
            found = findContainers((await recognizeBlock(c)).text)[0] ?? null
            if (!found && !stopped) found = findContainers((await recognizeSparse(c)).text)[0] ?? null
            for (const dir of [1, -1] as const) {
              if (found || stopped) return
              found = findContainers((await recognizeBlock(rotateCanvas(c, rotated, dir))).text)[0] ?? null
            }
          }
          await tryVertical(prepared)
          if (!found && !stopped) {
            const inv = prep(true)
            if (inv) await tryVertical(inv)
          }
        } else {
          found = findContainers((await recognizeBlock(prepared)).text)[0] ?? null
          if (!found && !stopped) {
            const inv = prep(true)
            if (inv) found = findContainers((await recognizeBlock(inv)).text)[0] ?? null
          }
        }
      } else {
        found = interpretLine(await recognizeLine(prepared))
        if (!found && !stopped) {
          const inv = prep(true)
          if (inv) found = interpretLine(await recognizeLine(inv))
        }
      }
      if (stopped) return

      // --- Moln ---
      if (isContainerMode) {
        if (found) return void onReadRef.current(found, { source: 'ocr' })
        if (cloudText && cloudDue(sig)) {
          markCloud(sig)
          const t1 = performance.now()
          try {
            const text = await cloudReadText(await captureJpeg(video, crop, 0.15))
            const ms = Math.round(performance.now() - t1)
            const r = findContainers(text)[0] ?? null
            lastCloudFound = !!r
            info(r ? `${r.value} ✓ kontrollsiffra · ${ms} ms` : `inget giltigt nummer (läste "${text.replace(/\s+/g, ' ').slice(0, 24)}") · ${ms} ms`)
            if (!stopped) onReadRef.current(r, { source: 'cloud' })
          } catch (e) {
            info(`fel: ${e instanceof Error ? e.message : e}`)
            if (e instanceof AiUnavailable) onUnavailRef.current(e.reason, 'text')
          }
        }
        return
      }

      if (found?.kind === 'container' || !ai) return void onReadRef.current(found, { source: 'ocr' })
      if (cloudDue(sig)) {
        markCloud(sig)
        const t1 = performance.now()
        try {
          const res = await aiReadPlate(await captureJpeg(video, crop))
          const ms = Math.round(performance.now() - t1)
          info(res.plate ? `${res.plate} ${Math.round(res.score * 100)}% · ${ms} ms` : `ingen skylt hittad · ${ms} ms`)
          if (stopped) return
          lastCloudFound = !!res.plate
          const r = res.plate ? resolvePlate(res.plate, { strict: true, stripBand: true }) : null
          onReadRef.current(r, { source: 'ai', score: res.score })
        } catch (e) {
          info(`fel: ${e instanceof Error ? e.message : e}`)
          if (e instanceof AiUnavailable) onUnavailRef.current(e.reason, 'plate')
          else onReadRef.current(found, { source: 'ocr' }) // tillfälligt fel (t.ex. offline): lokal läsning
        }
      }
    }

    const loop = async () => {
      try {
        await initOcr()
      } catch {
        return
      }
      while (!stopped) {
        const t0 = performance.now()
        try {
          await tick()
        } catch (e) {
          console.warn('OCR misslyckades', e)
        }
        await new Promise((r) => setTimeout(r, Math.max(60, INTERVAL_MS - (performance.now() - t0))))
      }
    }
    void loop()
    return () => {
      stopped = true
    }
  }, [active, mode, vertical, ai, cloudText, videoRef, containerRef, frameRef])
}
