import { useEffect, useRef, useState } from 'react'
import { store } from '../data/store'
import { useSessions } from '../data/hooks'
import { LINK_PREFIX, parseSnapshot, snapshotFromLinkData, summarize, type Snapshot } from '../data/snapshot'
import { Modal } from './Modal'

interface Props {
  /** Data ur en länk (#/i/...) som redan öppnats. */
  linkData?: string
  onDone: (sessionId: string) => void
  onClose: () => void
}

/** TA EMOT: öppna en länk eller fil från en annan telefon. Visar vad som finns i den innan något sparas. */
export function ReceiveSheet({ linkData, onDone, onClose }: Props) {
  const sessions = useSessions()
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [paste, setPaste] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!linkData) return
    void snapshotFromLinkData(linkData).then((s) => (s ? setSnap(s) : setErr('Länken är trasig eller har klippts av. Be avsändaren skicka den igen, eller använd en fil.')))
  }, [linkData])

  const fromLinkText = async (text: string) => {
    const i = text.indexOf(LINK_PREFIX)
    if (i < 0) return setErr('Det där är ingen länk till en låsning.')
    const s = await snapshotFromLinkData(text.slice(i + LINK_PREFIX.length).trim().split(/\s/)[0])
    s ? (setSnap(s), setErr('')) : setErr('Länken är trasig eller har klippts av.')
  }

  const fromFile = async (f: File | undefined) => {
    if (!f) return
    if (f.size > 5_000_000) return setErr('Filen är för stor för att vara en låsning.')
    try {
      const s = parseSnapshot(JSON.parse(await f.text()))
      s ? (setSnap(s), setErr('')) : setErr('Filen är ingen låsning från den här appen.')
    } catch {
      setErr('Filen går inte att läsa.')
    }
  }

  const run = async (into?: string) => {
    if (!snap) return
    setBusy(true)
    try {
      const r = await store.importSnapshot(snap, into)
      onDone(r.id)
    } catch {
      setErr('Det gick inte att spara. Är låsningen avslutad? Öppna den igen först.')
    } finally {
      setBusy(false)
    }
  }

  const open = sessions?.filter((s) => !s.endedAt) ?? []
  const sum = snap ? summarize(snap) : null

  return (
    <Modal onClose={onClose} align="top">
      <div className="space-y-4 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[24px] leading-tight font-extrabold">Ta emot låsning</h2>
            <p className="mt-1 text-[15px] leading-snug text-dim">Öppna en fil eller klistra in en länk du fått.</p>
          </div>
          <button onClick={onClose} className="btn-ghost tap h-[var(--h-btn)] px-4 text-[length:var(--fs-btn)]">
            Stäng
          </button>
        </div>

        {err && <p role="alert" className="rounded-[var(--radius)] border border-alarm/50 bg-alarm/10 p-3 text-[15px] font-semibold text-alarm">{err}</p>}

        {!snap ? (
          <>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => void fromFile(e.target.files?.[0])} />
            <button onClick={() => fileRef.current?.click()} className="btn-primary tap h-[var(--h-main)] w-full text-[length:calc(var(--fs-btn)+2px)]">
              Välj fil
            </button>
            <div className="space-y-2">
              <textarea
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
                rows={3}
                placeholder="Klistra in länken här"
                aria-label="Länk till låsning"
                className="w-full resize-none rounded-[var(--radius)] border border-line bg-ink p-3 font-mono text-[14px] text-white placeholder:text-white/30"
              />
              <button onClick={() => void fromLinkText(paste)} disabled={!paste.trim()} className="btn-ghost tap h-[var(--h-btn)] w-full text-[length:var(--fs-btn)] disabled:opacity-40">
                Öppna länken
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="surface space-y-1 p-3">
              <div className="text-[18px] font-bold">{snap.name}</div>
              <div className="text-[15px] text-dim">
                <span className="font-mono font-bold text-white">{sum!.scanned}</span> skannade · <span className="font-mono font-bold text-white">{sum!.paper}</span> på papperet · <span className="font-mono font-bold text-white">{sum!.checked}</span> avbockade
              </div>
              <div className="text-[13px] text-dim">Sparad {new Date(snap.savedAt).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' })}</div>
            </div>
            <button onClick={() => void run()} disabled={busy} className="btn-primary tap h-[var(--h-main)] w-full text-[length:calc(var(--fs-btn)+2px)] disabled:opacity-50">
              Öppna som ny låsning
            </button>
            {open.length > 0 && (
              <div className="space-y-2">
                <h3 className="px-1 text-[13px] font-bold tracking-wide text-dim uppercase">Eller slå ihop med pågående</h3>
                {open.map((s) => (
                  <button key={s.id} onClick={() => void run(s.id)} disabled={busy} className="btn-ghost tap flex h-[var(--h-btn)] w-full items-center justify-between px-4 text-[length:var(--fs-btn)] disabled:opacity-50">
                    <span className="truncate">{s.name}</span>
                    <span className="font-mono text-[15px] text-dim">{s.count}</span>
                  </button>
                ))}
                <p className="text-[13px] leading-snug text-dim">Vid ihopslagning behålls allt du redan har. Bara nya nummer läggs till, och en avbockad rad förblir avbockad.</p>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
