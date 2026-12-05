import { useState } from 'react'
import { CATEGORIES, CATEGORY_BY_ID } from '../lib/categories'
import { clock } from '../lib/format'
import type { Entry } from '../data/types'
import type { FixedVehicle } from '../config/fixedVehicles'
import { CheckIcon, CopyIcon, ShareIcon } from './Icons'
import { copyText } from '../lib/share'

interface Props {
  title: string
  entries: Entry[]
  /** Fasta fordon som är på plats (visas överst i listan). */
  fixed: FixedVehicle[]
  onFixedRemove: (id: string) => void
  /** translateY i px medan användaren drar; null = ingen drag. */
  open: boolean
  dragY: number | null
  onClose: () => void
  onPick: (e: Entry) => void
  /** Öppnar Dela och exportera. */
  onExport: () => void
  dragHandlers: React.HTMLAttributes<HTMLElement>
}

export function ListSheet({ title, entries, fixed, onFixedRemove, open, dragY, onClose, onPick, onExport, dragHandlers }: Props) {
  const [copied, setCopied] = useState<string | null>(null)
  const ordered = [...entries].reverse() // nyast först
  const counts = CATEGORIES.map((c) => ({ c, n: entries.filter((e) => e.category === c.id).length }))

  /** Kopierar ett nummer, eller hela listan (ett nummer per rad) när `what` är 'all'. */
  const copy = async (what: string) => {
    const text = what === 'all' ? [...fixed.map((v) => v.label), ...entries.map((e) => e.plate)].join('\n') : what
    if (await copyText(text)) {
      setCopied(what)
      setTimeout(() => setCopied((c) => (c === what ? null : c)), 1600)
    }
  }

  // Under drag följer sheet fingret; annars glider den in/ut.
  const dragging = dragY !== null
  const translate = open ? `translateY(${Math.max(0, dragY ?? 0)}px)` : `translateY(calc(100% + ${Math.min(0, dragY ?? 0)}px))`

  return (
    <>
      <div className={`fixed inset-0 z-30 bg-slate-900/45 transition-opacity ${open || dragging ? 'opacity-100' : 'pointer-events-none opacity-0'}`} onClick={onClose} />
      <section
        aria-hidden={!open}
        className="surface fixed inset-x-0 bottom-0 z-40 flex h-[88dvh] flex-col rounded-b-none border-b-0"
        style={{ transform: translate, transition: dragging ? 'none' : 'transform 220ms cubic-bezier(0.2,0.8,0.2,1)' }}
      >
        {/* Bara greppytan fångar drag – knapparna ska fortfarande kunna tryckas. */}
        <div {...dragHandlers} role="button" aria-label="Dra ned för att stänga" className="flex h-8 shrink-0 touch-none items-center justify-center">
          <div className="h-1 w-10 rounded-full bg-line" />
        </div>
        <div className="shrink-0 px-4 pb-3">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[22px] leading-tight font-extrabold">{title}</h2>
              <p className="text-[14px] text-dim">{entries.length + fixed.length} nummer</p>
            </div>
            <button onClick={() => copy('all')} aria-label="Kopiera alla nummer" title="Kopiera alla nummer" className="btn-ghost tap flex h-[var(--h-btn)] w-[var(--h-btn)] items-center justify-center">
              {copied === 'all' ? <CheckIcon size={24} /> : <CopyIcon size={22} />}
            </button>
            <button onClick={onExport} aria-label="Dela och exportera" title="Dela och exportera" className="btn-ghost tap flex h-[var(--h-btn)] w-[var(--h-btn)] items-center justify-center">
              <ShareIcon size={22} />
            </button>
            <button onClick={onClose} className="btn-primary tap h-[var(--h-btn)] px-5 text-[length:var(--fs-btn)]">
              Stäng
            </button>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {counts.map(({ c, n }) => (
              <div key={c.id} className="rounded-lg border border-line bg-ink py-1.5 text-center">
                <div className="font-mono text-[20px] leading-none font-extrabold" style={{ color: c.hexText }}>
                  {n}
                </div>
                <div className="mt-0.5 text-[11px] font-semibold text-dim">{c.short}</div>
              </div>
            ))}
          </div>
        </div>

        <ul className="min-h-0 flex-1 overflow-y-auto border-t border-line pb-[env(safe-area-inset-bottom)]">
          {ordered.length === 0 && fixed.length === 0 && <li className="p-10 text-center text-[16px] text-dim">Inga nummer ännu.</li>}
          {fixed.map((v) => (
            <li key={v.id} className="flex items-center border-b border-line/60">
              <button onClick={() => onFixedRemove(v.id)} aria-label={`Ta bort ${v.label} ur listan`} className="tap flex h-[var(--h-row)] min-w-0 flex-1 items-center gap-3 pl-4 text-left">
                <span className="h-8 w-1 shrink-0 rounded-sm bg-ok" />
                <span className="min-w-0 flex-1 truncate font-mono text-[length:calc(var(--fs-plate)-4px)] leading-none font-bold">{v.label}</span>
                <span className="text-[15px] leading-none font-bold text-ok">Fast</span>
              </button>
              <CopyBtn text={v.label} copied={copied === v.label} onCopy={copy} />
            </li>
          ))}
          {ordered.map((e) => {
            const cat = CATEGORY_BY_ID[e.category]
            return (
              <li key={e.id} className="flex items-center border-b border-line/60">
                <button onClick={() => onPick(e)} className="tap flex h-[var(--h-row)] min-w-0 flex-1 items-center gap-3 pl-4 text-left">
                  <span className="h-8 w-1 shrink-0 rounded-sm" style={{ background: cat.hex }} />
                  <span className="min-w-0 flex-1 truncate font-mono text-[length:calc(var(--fs-plate)-4px)] leading-none font-bold">{e.plate}</span>
                  <span className="text-right">
                    <span className="block text-[15px] leading-none font-bold" style={{ color: cat.hexText }}>
                      {cat.short}
                    </span>
                    <span className="mt-1 block font-mono text-[12px] text-dim">{clock(e.createdAt)}</span>
                  </span>
                </button>
                <CopyBtn text={e.plate} copied={copied === e.plate} onCopy={copy} />
              </li>
            )
          })}
        </ul>
      </section>
    </>
  )
}

/** Liten kopieraknapp på varje rad: ett tryck kopierar numret. */
function CopyBtn({ text, copied, onCopy }: { text: string; copied: boolean; onCopy: (t: string) => void }) {
  return (
    <button
      onClick={() => onCopy(text)}
      aria-label={`Kopiera ${text}`}
      title="Kopiera numret"
      className={`tap mx-1 flex h-11 min-h-0 w-11 min-w-0 shrink-0 items-center justify-center rounded-lg ${copied ? 'text-ok' : 'text-dim hover:bg-raised'}`}
    >
      {copied ? <CheckIcon size={20} /> : <CopyIcon size={20} />}
    </button>
  )
}
