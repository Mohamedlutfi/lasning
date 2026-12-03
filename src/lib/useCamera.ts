import { useCallback, useEffect, useRef, useState } from 'react'

export type CameraStatus = 'starting' | 'live' | 'error'

function explain(e: unknown): string {
  if (!navigator.mediaDevices?.getUserMedia) {
    return 'Kameran kräver säker anslutning (HTTPS). Öppna appen via https-adressen.'
  }
  const name = (e as DOMException)?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Kameran är blockerad. Tillåt kamera för den här sidan i webbläsarens inställningar.'
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Hittade ingen kamera.'
  if (name === 'NotReadableError') return 'Kameran används av en annan app. Stäng den och försök igen.'
  return 'Kameran startade inte.'
}

export function useCamera(videoRef: React.RefObject<HTMLVideoElement | null>) {
  const [status, setStatus] = useState<CameraStatus>('starting')
  const [error, setError] = useState('')
  const [torchSupported, setTorchSupported] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const streamRef = useRef<MediaStream | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false

    const stop = () => {
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }

    const start = async () => {
      stop()
      setStatus('starting')
      setTorchOn(false)
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-mediadevices')
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        const track = stream.getVideoTracks()[0]
        const caps: any = track.getCapabilities?.() ?? {}
        setTorchSupported(!!caps.torch)
        if (caps.focusMode?.includes?.('continuous')) {
          track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as any] }).catch(() => {})
        }
        const v = videoRef.current
        if (v) {
          v.srcObject = stream
          await v.play().catch(() => {})
        }
        setStatus('live')
      } catch (e) {
        if (cancelled) return
        setError(explain(e))
        setStatus('error')
      }
    }

    void start()

    // Kameran stoppas av systemet när appen hamnar i bakgrunden – starta om när den kommer tillbaka.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      const alive = streamRef.current?.getVideoTracks().some((t) => t.readyState === 'live')
      if (!alive) void start()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      stop()
    }
  }, [attempt, videoRef])

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track) return
    const next = !torchOn
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as any] })
      setTorchOn(next)
    } catch {
      /* stöds inte */
    }
  }, [torchOn])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  return { status, error, torchSupported, torchOn, toggleTorch, retry }
}
