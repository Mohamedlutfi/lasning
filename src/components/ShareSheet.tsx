import { useState } from 'react'
import { copyText, shareText } from '../lib/share'
import { CheckIcon, CopyIcon, PrintIcon, ShareIcon, TableIcon } from './Icons'
import { Modal } from './Modal'

interface Props {
  text: string
  /** True när varken delning eller urklipp fungerade: texten ska markeras för hand. */
  manualFallback?: boolean
  onPrint: () => void
  /** Skickar hela låsningen (länk/fil) så att vakten kan öppna den i sin egen app. */
  onTransfer?: () => void
  /** Öppnar Dela och exportera (PDF, Excel, SVG). */
  onExport?: () => void
  onClose: () => void
}

/** Förhandsvisning av texten som skickas till vakten, med Skicka, Kopiera och Skriv ut. Texten går alltid att markera. */
export function ShareSheet({ text, manualFallback = false, onPrint, onTransfer, onExport, onClose }: Props) {
  const [msg, setMsg] = useState(manualFallback ? 'Det gick inte att skicka eller kopiera automatiskt. Markera texten nedan och kopiera den.' : '')
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  return (
    <Modal onClose={onClose}>
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[24px] leading-tight font-extrabold">Skicka till vakten</h2>
            <p className="mt-1 text-[15px] leading-snug text-dim">Så här ser texten ut. Du kan markera och kopiera den själv.</p>
          </div>
          <button onClick={onClose} className="btn-ghost tap h-[var(--h-btn)] px-4 text-[length:var(--fs-btn)]">
            Stäng
          </button>
        </div>

        <textarea
          readOnly
          value={text}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Sammanfattning att skicka"
          rows={Math.min(14, text.split('\n').length + 1)}
          className="w-full resize-none rounded-[var(--radius)] border border-line bg-ink p-3 font-mono text-[14px] leading-snug text-fg"
        />

        {msg && <p role="status" className="rounded-[var(--radius)] border border-line bg-raised p-3 text-[15px] font-semibold">{msg}</p>}

        <div className="grid grid-cols-1 gap-2">
          {canShare && (
            <button
              onClick={async () => {
                const r = await shareText(text)
                if (r === 'copied') setMsg('Kopierad. Klistra in i ett meddelande.')
                if (r === 'manual') setMsg('Det gick inte att kopiera automatiskt. Markera texten ovan.')
              }}
              className="btn-primary tap flex h-[var(--h-main)] items-center justify-center gap-3 text-[length:calc(var(--fs-btn)+2px)]"
            >
              <ShareIcon size={24} />
              Skicka
            </button>
          )}
          <button
            onClick={async () => setMsg((await copyText(text)) ? 'Kopierad. Klistra in i ett meddelande.' : 'Det gick inte att kopiera automatiskt. Markera texten ovan.')}
            className={`tap flex h-[var(--h-btn)] items-center justify-center gap-2 text-[length:var(--fs-btn)] ${canShare ? 'btn-ghost' : 'btn-primary h-[var(--h-main)]'}`}
          >
            {msg.startsWith('Kopierad') ? <CheckIcon size={22} /> : <CopyIcon size={22} />}
            Kopiera text
          </button>
          {onExport && (
            <button onClick={onExport} className="btn-ghost tap flex h-[var(--h-btn)] items-center justify-center gap-2 text-[length:var(--fs-btn)]">
              <TableIcon size={22} />
              Exportera som PDF, Excel eller SVG
            </button>
          )}
          {onTransfer && (
            <button onClick={onTransfer} className="btn-ghost tap flex h-[var(--h-btn)] items-center justify-center gap-2 text-[length:var(--fs-btn)]">
              <ShareIcon size={22} />
              Skicka hela låsningen (länk / fil)
            </button>
          )}
          <button onClick={onPrint} className="btn-ghost tap flex h-[var(--h-btn)] items-center justify-center gap-2 text-[length:var(--fs-btn)]">
            <PrintIcon size={22} />
            Skriv ut / PDF
          </button>
        </div>
      </div>
    </Modal>
  )
}
