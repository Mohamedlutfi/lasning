import { useEffect, useState } from 'react'
import { store } from '../data/store'
import { MAX_LINK_CHARS, snapshotFileName, snapshotToLink, summarize, type Snapshot } from '../data/snapshot'
import { copyText, shareText } from '../lib/share'
import { CheckIcon, CopyIcon, ShareIcon } from './Icons'
import { Modal } from './Modal'
import { Qr } from './Qr'

/** QR-koder blir svåra att läsa av en telefonkamera när texten är lång. */
const MAX_QR_CHARS = 1400

/** Skickar låsningen till en annan telefon eller dator som länk, QR eller fil. Ingen server: allt ligger i länken/filen. */
export function TransferSheet({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [link, setLink] = useState('')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    let live = true
    void (async () => {
      const s = await store.exportSession(sessionId)
      const l = await snapshotToLink(s, location.href)
      if (live) {
        setSnap(s)
        setLink(l)
      }
    })()
    return () => {
      live = false
    }
  }, [sessionId])

  const tooLong = link.length > MAX_LINK_CHARS
  const sum = snap ? summarize(snap) : null

  const file = () => (snap ? new File([JSON.stringify(snap)], snapshotFileName(snap), { type: 'application/json' }) : null)

  const sendFile = async () => {
    const f = file()
    if (!f) return
    try {
      if (navigator.canShare?.({ files: [f] })) {
        await navigator.share({ files: [f], title: snap?.name })
        return
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
    saveFile(f)
    setMsg('Filen är sparad i nedladdningar.')
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[24px] leading-tight font-extrabold">Skicka låsningen</h2>
            <p className="mt-1 text-[15px] leading-snug text-dim">Till vaktens telefon eller dator. Mottagaren får en kopia av listorna.</p>
          </div>
          <button onClick={onClose} className="btn-ghost tap h-[var(--h-btn)] px-4 text-[length:var(--fs-btn)]">
            Stäng
          </button>
        </div>

        {sum && (
          <p className="surface px-3 py-2 text-[15px] leading-snug">
            <span className="font-mono font-bold">{sum.scanned}</span> skannade · <span className="font-mono font-bold">{sum.paper}</span> på papperet · <span className="font-mono font-bold">{sum.checked}</span> avbockade
          </p>
        )}

        {msg && <p role="status" className="rounded-[var(--radius)] border border-ok/50 bg-ok/10 px-3 py-2 text-[15px] font-semibold text-ok">{msg}</p>}

        {link && !tooLong && (
          <>
            {link.length <= MAX_QR_CHARS && <Qr text={link} />}
            <button
              onClick={async () => {
                const r = await shareText(link, `Låsning ${snap?.name ?? ''}`.trim())
                if (r === 'copied') setMsg('Länken är kopierad. Klistra in den i ett meddelande.')
              }}
              className="btn-primary tap flex h-[var(--h-main)] w-full items-center justify-center gap-3 text-[length:calc(var(--fs-btn)+2px)]"
            >
              <ShareIcon size={24} />
              Skicka länk
            </button>
            <button
              onClick={async () => setMsg((await copyText(link)) ? 'Länken är kopierad.' : 'Det gick inte att kopiera automatiskt.')}
              className="btn-ghost tap flex h-[var(--h-btn)] w-full items-center justify-center gap-2 text-[length:var(--fs-btn)]"
            >
              {msg.startsWith('Länken') ? <CheckIcon size={20} /> : <CopyIcon size={20} />}
              Kopiera länk
            </button>
          </>
        )}
        {tooLong && <p className="rounded-[var(--radius)] border border-trailer/50 bg-trailer/10 p-3 text-[14px] leading-snug font-semibold text-trailer">Låsningen är för stor för en länk. Skicka den som fil i stället.</p>}

        <button onClick={() => void sendFile()} className={`tap flex h-[var(--h-btn)] w-full items-center justify-center gap-2 text-[length:var(--fs-btn)] ${tooLong ? 'btn-primary h-[var(--h-main)]' : 'btn-ghost'}`}>
          Skicka / spara som fil
        </button>

        <p className="text-[13px] leading-snug text-dim">
          Länken och filen innehåller listorna men skickas inte till någon server. Behöver vakten en uppdatering skickar du igen: nummer som redan finns dubbleras aldrig, och en avbockad rad förblir avbockad.
        </p>
      </div>
    </Modal>
  )
}

export function saveFile(f: File) {
  const url = URL.createObjectURL(f)
  const a = document.createElement('a')
  a.href = url
  a.download = f.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
