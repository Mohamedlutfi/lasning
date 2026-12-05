import { useState } from 'react'
import {
  docNumbers,
  docToPdf,
  docToSvg,
  docToXlsx,
  docTsv,
  downloadBlob,
  exportFileName,
  shareFile,
  type ExportDoc,
} from '../lib/exporters'
import { copyText, shareText } from '../lib/share'
import { CheckIcon, CopyIcon, ShareIcon, TableIcon } from './Icons'
import { Modal } from './Modal'

interface Props {
  doc: ExportDoc
  /** Skickar hela låsningen (länk/fil) till en annan telefon. */
  onTransfer?: () => void
  onClose: () => void
}

type Fmt = 'pdf' | 'xlsx' | 'svg'
const FORMATS: { id: Fmt; label: string; hint: string }[] = [
  { id: 'pdf', label: 'PDF', hint: 'Läsbar lista, skriv ut' },
  { id: 'xlsx', label: 'Excel', hint: 'Ett blad per lista' },
  { id: 'svg', label: 'SVG', hint: 'Bild, skarp i alla storlekar' },
]

/** Kopiera, dela och exportera listan: text, PDF, Excel och SVG. */
export function ExportSheet({ doc, onTransfer, onClose }: Props) {
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState<Fmt | null>(null)
  const numbers = docNumbers(doc)
  const count = numbers ? numbers.split('\n').length : 0

  const flash = (m: string) => {
    setMsg(m)
    window.setTimeout(() => setMsg(''), 2600)
  }
  const copy = async (text: string, what: string) => flash((await copyText(text)) ? `${what} kopierad.` : 'Det gick inte att kopiera. Markera texten i listan.')

  const save = async (fmt: Fmt) => {
    setBusy(fmt)
    try {
      const blob = fmt === 'pdf' ? docToPdf(doc) : fmt === 'xlsx' ? await docToXlsx(doc) : new Blob([docToSvg(doc)], { type: 'image/svg+xml' })
      const name = exportFileName(doc, fmt)
      const r = await shareFile(blob, name, doc.title)
      if (r === 'unsupported') {
        downloadBlob(blob, name)
        flash(`${name} sparad.`)
      } else if (r === 'shared') flash('Delad.')
    } catch (e) {
      console.error(e)
      flash('Kunde inte skapa filen.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[24px] leading-tight font-extrabold">Dela och exportera</h2>
            <p className="mt-1 truncate text-[15px] leading-snug text-dim">
              {doc.title} · {count} nummer
            </p>
          </div>
          <button onClick={onClose} className="btn-ghost tap h-[var(--h-btn)] px-4 text-[length:var(--fs-btn)]">
            Stäng
          </button>
        </div>

        {msg && (
          <p role="status" className="rounded-[var(--radius)] border border-ok/40 bg-ok/10 px-3 py-2 text-[15px] font-semibold text-ok">
            {msg}
          </p>
        )}

        <section aria-label="Kopiera" className="space-y-2">
          <h3 className="text-[13px] font-bold tracking-wide text-dim uppercase">Kopiera</h3>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => copy(numbers, 'Numren')} className="btn-ghost tap flex h-[var(--h-btn)] items-center justify-center gap-2 text-[length:var(--fs-btn)]">
              <CopyIcon size={20} />
              Bara numren
            </button>
            <button onClick={() => copy(docTsv(doc), 'Tabellen')} className="btn-ghost tap flex h-[var(--h-btn)] items-center justify-center gap-2 text-[length:var(--fs-btn)]">
              <TableIcon size={20} />
              Som tabell
            </button>
          </div>
          <p className="text-[13px] leading-snug text-dim">Numren: ett per rad, redo att klistras in. Tabellen går att klistra in i Excel.</p>
        </section>

        <section aria-label="Spara som fil" className="space-y-2">
          <h3 className="text-[13px] font-bold tracking-wide text-dim uppercase">Spara eller skicka som fil</h3>
          <div className="grid grid-cols-3 gap-2">
            {FORMATS.map((f) => (
              <button
                key={f.id}
                onClick={() => save(f.id)}
                disabled={busy !== null}
                className="btn-ghost tap flex min-h-[var(--h-main)] flex-col items-center justify-center gap-0.5 px-1 py-2 disabled:opacity-60"
              >
                <span className="text-[20px] leading-none font-extrabold">{busy === f.id ? '…' : f.label}</span>
                <span className="text-[11px] leading-tight font-semibold text-dim">{f.hint}</span>
              </button>
            ))}
          </div>
          <p className="text-[13px] leading-snug text-dim">På telefonen öppnas delningsbladet (Meddelanden, WhatsApp, Mejl, Filer). På datorn sparas filen.</p>
        </section>

        <section aria-label="Skicka" className="space-y-2">
          <h3 className="text-[13px] font-bold tracking-wide text-dim uppercase">Skicka</h3>
          <button
            onClick={async () => {
              const r = await shareText(`${doc.title}\n\n${numbers}`, doc.title)
              if (r === 'copied') flash('Kopierad. Klistra in i ett meddelande.')
              if (r === 'manual') flash('Det gick inte att skicka. Använd Kopiera ovan.')
            }}
            className="btn-primary tap flex h-[var(--h-main)] w-full items-center justify-center gap-3 text-[length:calc(var(--fs-btn)+2px)]"
          >
            <ShareIcon size={24} />
            Dela numren som text
          </button>
          {onTransfer && (
            <button onClick={onTransfer} className="btn-ghost tap flex h-[var(--h-btn)] w-full items-center justify-center gap-2 text-[length:var(--fs-btn)]">
              {msg.startsWith('Delad') ? <CheckIcon size={20} /> : <ShareIcon size={20} />}
              Skicka hela låsningen (länk, QR eller fil)
            </button>
          )}
        </section>
      </div>
    </Modal>
  )
}
