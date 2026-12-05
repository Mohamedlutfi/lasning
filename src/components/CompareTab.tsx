import { useEffect, useRef, useState } from 'react'
import { store } from '../data/store'
import type { CompareState } from '../data/hooks'
import { CATEGORY_BY_ID, type Category } from '../lib/categories'
import { normalize } from '../lib/plates'
import { feedbackTap } from '../lib/feedback'
import { BackIcon, CheckIcon, CopyIcon, PrintIcon, ShareIcon } from './Icons'
import { useSessionCtx } from './SessionContext'
import { clock } from '../lib/format'
import { copyText } from '../lib/share'
import type { SessionTab } from './Session'

interface Props {
  sessionId: string
  cmp: CompareState
  onExit: () => void
  onTab: (t: SessionTab) => void
}

/** Jämförelse: vad ska checkas IN och UT i webbtools? */
export function CompareTab({ sessionId, cmp, onExit, onTab }: Props) {
  const { readOnly, openShare, openPrint, sendToGuard, endSession, reopenSession, session, openTransfer } = useSessionCtx()
  const [sessionName, setSessionName] = useState('')
  const [sendMsg, setSendMsg] = useState('')
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [showMatch, setShowMatch] = useState(true)
  const [copied, setCopied] = useState<'in' | 'out' | null>(null)
  const [undo, setUndo] = useState<{ action: 'in' | 'out'; plate: string } | null>(null)
  const undoTimer = useRef<number | undefined>(undefined)
  const inRef = useRef<HTMLElement>(null)
  const outRef = useRef<HTMLElement>(null)

  useEffect(() => {
    void store.getSession(sessionId).then((s) => s && setSessionName(s.name))
  }, [sessionId])

  const { result, checks } = cmp
  const isDone = (action: 'in' | 'out', plate: string) => checks.some((c) => c.action === action && c.plate === normalize(plate) && c.done)

  // Klara rader stryks över och hamnar längst ner (stabil ordning i övrigt).
  const inRows = [...result.in].sort((a, b) => Number(isDone('in', a.plate)) - Number(isDone('in', b.plate)))
  const outRows = [...result.out].sort((a, b) => Number(isDone('out', a)) - Number(isDone('out', b)))
  const inLeft = result.in.filter((i) => !isDone('in', i.plate)).length
  const outLeft = result.out.filter((p) => !isDone('out', p)).length

  const toggle = (action: 'in' | 'out', plate: string) => {
    if (readOnly) return
    feedbackTap()
    const next = !isDone(action, plate)
    void store.setCheck(sessionId, action, normalize(plate), next)
    window.clearTimeout(undoTimer.current)
    if (next) {
      // Visar "Ångra" en stund så att en felaktig tryckning enkelt tas tillbaka.
      setUndo({ action, plate })
      undoTimer.current = window.setTimeout(() => setUndo(null), 6000)
    } else setUndo(null)
  }

  /** Kopierar det som återstår (obockat) som text, ett nummer per rad. */
  const copyRemaining = async (action: 'in' | 'out') => {
    const lines =
      action === 'in'
        ? result.in.filter((i) => !isDone('in', i.plate)).map((i) => `${i.plate}\t${CATEGORY_BY_ID[i.category as Category]?.label ?? ''}`.trim())
        : result.out.filter((p) => !isDone('out', p))
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopied(action)
      window.setTimeout(() => setCopied(null), 1800)
    } catch {
      /* urklipp saknas */
    }
  }

  return (
    <div className="relative flex h-full flex-col bg-ink">
      <header className="flex shrink-0 items-center gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <button onClick={onExit} aria-label="Tillbaka till startsidan" className="btn-ghost tap flex h-[var(--h-bar)] w-[var(--h-bar)] shrink-0 items-center justify-center">
          <BackIcon size={24} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-[20px] leading-tight font-extrabold">Jämför</h1>
          <p className="truncate text-[13px] text-dim">{sessionName}</p>
        </div>
        <button onClick={openShare} aria-label="Dela med vakten" className="btn-ghost tap flex h-[var(--h-bar)] w-[var(--h-bar)] shrink-0 items-center justify-center">
          <ShareIcon size={22} />
        </button>
      </header>

      {!cmp.ready ? (
        <p className="p-6 text-center text-dim">Laddar…</p>
      ) : !cmp.hasPaper ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <h2 className="text-[26px] leading-tight font-extrabold">Lägg in papperslistan först</h2>
          <p className="max-w-sm text-[17px] leading-snug text-dim">
            Jämförelsen behöver listan från webbtools för att räkna ut vad som ska checkas in och ut.
          </p>
          <button onClick={() => onTab('papper')} className="btn-primary tap h-[var(--h-main)] w-full max-w-sm text-[length:calc(var(--fs-btn)+2px)]">
            Gå till Papper
          </button>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          <div className="mx-auto w-full max-w-5xl space-y-5">
          {/* Räknare: hur många som är kvar */}
          <div className="grid grid-cols-2 gap-2">
            <Counter label="Checka in" tone="ok" left={inLeft} total={result.in.length} onClick={() => inRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
            <Counter label="Checka ut" tone="alarm" left={outLeft} total={result.out.length} onClick={() => outRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
          </div>

          <div className="space-y-2 lg:grid lg:grid-cols-[3fr_2fr] lg:items-stretch lg:gap-2 lg:space-y-0">
            <button
              onClick={async () => {
                const r = await sendToGuard()
                setSendMsg(r === 'copied' ? 'Kopierad. Klistra in i ett meddelande till vakten.' : r === 'shared' ? 'Skickat.' : '')
                window.setTimeout(() => setSendMsg(''), 5000)
              }}
              className="btn-primary tap flex h-[var(--h-main)] w-full items-center justify-center gap-3 text-[length:calc(var(--fs-btn)+3px)]"
            >
              <ShareIcon size={26} />
              Skicka till vakten
            </button>
            {sendMsg && <p role="status" className="rounded-[var(--radius)] border border-ok/50 bg-ok/10 px-3 py-2 text-[15px] font-semibold text-ok lg:col-span-2">{sendMsg}</p>}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:order-none">
              <button onClick={openTransfer} className="btn-ghost tap flex h-[var(--h-btn)] items-center justify-center gap-2 text-[length:var(--fs-btn)]">
                <ShareIcon size={22} />
                Skicka låsningen
              </button>
              <button onClick={openPrint} className="btn-ghost tap flex h-[var(--h-btn)] items-center justify-center gap-2 text-[length:var(--fs-btn)]">
                <PrintIcon size={22} />
                Skriv ut / PDF
              </button>
            </div>
          </div>

          {result.check.length > 0 && (
            <section aria-label="Kontrollera">
              <SectionTitle title="Kontrollera" count={result.check.length} tone="text-trailer-dk" />
              <p className="mb-2 px-1 text-[14px] leading-snug text-dim">Nästan lika nummer. Är det samma fordon, eller två olika?</p>
              <ul className="space-y-2">
                {result.check.map((p) => (
                  <li key={`${p.scanned.id}|${p.paper}`} className="surface space-y-3 p-3">
                    <div className="space-y-1">
                      <PairLine label="Skannad" value={p.scanned.plate} />
                      <PairLine label="Papper" value={p.paper} />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => void store.renameEntryPlate(p.scanned.id, p.paper)}
                        disabled={readOnly}
                        className="btn-primary tap h-[var(--h-btn)] text-[length:var(--fs-btn)] disabled:opacity-40"
                      >
                        Samma
                      </button>
                      <button
                        onClick={() => void store.markDifferent(sessionId, normalize(p.scanned.plate), p.paper)}
                        disabled={readOnly}
                        className="btn-ghost tap h-[var(--h-btn)] text-[length:var(--fs-btn)] disabled:opacity-40"
                      >
                        Olika
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
          <section ref={inRef} aria-label="Checka in" className="scroll-mt-2">
            <SectionTitle
              title="Checka in"
              count={inLeft}
              tone="text-ok"
              sub="Skannat, men står inte på papperet"
              action={<CopyButton done={copied === 'in'} disabled={inLeft === 0} onClick={() => void copyRemaining('in')} />}
            />
            {inRows.length === 0 ? (
              <Empty>Inget att checka in.</Empty>
            ) : (
              <ul className="space-y-2">
                {inRows.map((i) => (
                  <Row
                    key={i.id}
                    disabled={readOnly}
                    plate={i.plate}
                    done={isDone('in', i.plate)}
                    tone="ok"
                    stripe={CATEGORY_BY_ID[i.category as Category]?.hex}
                    meta={CATEGORY_BY_ID[i.category as Category]?.long}
                    onToggle={() => toggle('in', i.plate)}
                  />
                ))}
              </ul>
            )}
          </section>

          <section ref={outRef} aria-label="Checka ut" className="scroll-mt-2">
            <SectionTitle
              title="Checka ut"
              count={outLeft}
              tone="text-alarm"
              sub="Står på papperet, men finns inte på området"
              action={<CopyButton done={copied === 'out'} disabled={outLeft === 0} onClick={() => void copyRemaining('out')} />}
            />
            {outRows.length === 0 ? (
              <Empty>Inget att checka ut.</Empty>
            ) : (
              <ul className="space-y-2">
                {outRows.map((p) => (
                  <Row key={p} disabled={readOnly} plate={p} done={isDone('out', p)} tone="alarm" meta="Står på papperet" onToggle={() => toggle('out', p)} />
                ))}
              </ul>
            )}
          </section>

          </div>

          <section aria-label="Behövs inte checkas in">
            <button onClick={() => setShowMatch((v) => !v)} aria-expanded={showMatch} className="mb-2 flex w-full items-start justify-between gap-3 px-1 text-left">
              <span>
                <span className="flex items-baseline gap-2 text-[20px] leading-tight font-extrabold">
                  <span className="text-accent">Behövs inte checkas in</span>
                  <span className="font-mono text-[16px] text-dim">{result.match.length}</span>
                </span>
                <span className="block text-[13px] text-dim">Finns både skannat och på papperet</span>
              </span>
              <span className="mt-1 text-[13px] text-dim">{showMatch ? '▲' : '▼'}</span>
            </button>
            {showMatch &&
              (result.match.length === 0 ? (
                <Empty>Inga nummer finns på båda listorna än.</Empty>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {result.match.map((m) => (
                    <li key={m.id} className="surface px-3 py-2 font-mono text-[16px] font-bold">
                      {m.plate}
                    </li>
                  ))}
                </ul>
              ))}
          </section>

          {(
          <section aria-label="Avsluta låsning" className="surface space-y-3 p-4">
            {readOnly ? (
              <>
                <p className="text-[16px] leading-snug font-semibold">
                  Låsningen avslutades {session?.endedAt ? clock(session.endedAt) : ''} och är skrivskyddad.
                </p>
                <button onClick={() => void reopenSession()} className="btn-ghost tap h-[var(--h-btn)] w-full text-[length:var(--fs-btn)]">
                  Öppna igen
                </button>
              </>
            ) : confirmEnd ? (
              <>
                <p className="text-[16px] leading-snug font-semibold">Avsluta låsningen? Listorna blir skrivskyddade. Du kan öppna den igen.</p>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => setConfirmEnd(false)} className="btn-ghost tap h-[var(--h-btn)] text-[length:var(--fs-btn)]">
                    Avbryt
                  </button>
                  <button
                    onClick={() => {
                      setConfirmEnd(false)
                      void endSession()
                    }}
                    className="btn-primary tap h-[var(--h-btn)] text-[length:var(--fs-btn)]"
                  >
                    Ja, avsluta
                  </button>
                </div>
              </>
            ) : (
              <button onClick={() => setConfirmEnd(true)} className="tap h-[var(--h-main)] w-full rounded-[var(--radius)] border-2 border-accent text-[length:calc(var(--fs-btn)+1px)] font-extrabold text-accent">
                Avsluta låsning
              </button>
            )}
          </section>
          )}
          </div>
        </div>
      )}
      {undo && (
        <div className="absolute inset-x-3 bottom-3 z-20 flex items-center justify-between gap-3 rounded-[var(--radius)] border border-line bg-raised p-2 pl-4 shadow-2xl">
          <span className="min-w-0 truncate text-[15px] font-semibold">
            Klart: <span className="font-mono">{undo.plate}</span>
          </span>
          <button
            onClick={() => {
              void store.setCheck(sessionId, undo.action, normalize(undo.plate), false)
              setUndo(null)
            }}
            className="btn-primary tap h-[var(--h-btn)] shrink-0 px-5 text-[length:var(--fs-btn)]"
          >
            Ångra
          </button>
        </div>
      )}
    </div>
  )
}

function Counter({ label, tone, left, total, onClick }: { label: string; tone: 'ok' | 'alarm'; left: number; total: number; onClick: () => void }) {
  const done = left === 0
  const color = tone === 'ok' ? 'var(--color-ok)' : 'var(--color-alarm)'
  return (
    <button
      onClick={onClick}
      className="tap rounded-[var(--radius)] border px-3 py-3 text-left"
      style={{ borderColor: `color-mix(in srgb, ${color} 55%, transparent)`, background: `color-mix(in srgb, ${color} ${done ? 6 : 14}%, var(--color-panel))` }}
    >
      <div className="text-[13px] font-bold tracking-wide uppercase" style={{ color }}>
        {label}
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="font-mono text-[44px] leading-none font-extrabold" style={{ color: done ? 'var(--color-dim)' : color }}>
          {left}
        </span>
        <span className="text-[14px] font-semibold text-dim">{done ? (total ? 'klart' : '–') : 'kvar'}</span>
      </div>
      {total > 0 && <div className="mt-1 font-mono text-[12px] text-dim">av {total}</div>}
    </button>
  )
}

function SectionTitle({ title, count, tone, sub, action }: { title: string; count: number; tone: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-start justify-between gap-3 px-1">
      <div>
        <h2 className="flex items-baseline gap-2 text-[20px] leading-tight font-extrabold">
          <span className={tone}>{title}</span>
          <span className="font-mono text-[16px] text-dim">{count}</span>
        </h2>
        {sub && <p className="text-[13px] text-dim">{sub}</p>}
      </div>
      {action}
    </div>
  )
}

function CopyButton({ done, disabled, onClick }: { done: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label="Kopiera det som är kvar"
      className="btn-ghost tap flex h-[var(--h-btn)] shrink-0 items-center gap-2 px-3.5 text-[15px] disabled:opacity-35"
    >
      {done ? <CheckIcon size={20} /> : <CopyIcon size={20} />}
      {done ? 'Kopierad' : 'Kopiera'}
    </button>
  )
}

function PairLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[14px] font-semibold text-dim">{label}</span>
      <span className="font-mono text-[length:calc(var(--fs-plate)-6px)] leading-tight font-bold">{value}</span>
    </div>
  )
}

function Empty({ children }: { children: string }) {
  return <p className="surface px-4 py-5 text-center text-[16px] text-dim">{children}</p>
}

function Row({
  plate,
  done,
  tone,
  stripe,
  meta,
  disabled,
  onToggle,
}: {
  plate: string
  done: boolean
  tone: 'ok' | 'alarm'
  stripe?: string
  meta?: string
  disabled?: boolean
  onToggle: () => void
}) {
  const [copied, setCopied] = useState(false)
  const color = tone === 'ok' ? 'var(--color-ok)' : 'var(--color-alarm)'
  return (
    <li className={`surface flex items-center overflow-hidden transition-opacity ${done ? 'opacity-45' : ''}`}>
      <span className="h-12 w-1 shrink-0 rounded-sm" style={{ background: stripe ?? color, marginLeft: 12 }} />
      <div className="min-w-0 flex-1 px-3 py-2">
        <button
          onClick={async () => {
            if (await copyText(plate)) {
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1500)
            }
          }}
          aria-label={`Kopiera ${plate}`}
          title="Klicka för att kopiera"
          className={`flex items-center gap-2 text-left font-mono text-[length:calc(var(--fs-plate)-4px)] leading-none font-bold select-text lg:text-[34px] ${done ? 'line-through' : ''}`}
        >
          {plate}
          {copied && <span className="font-sans text-[13px] font-bold text-ok no-underline">Kopierad</span>}
        </button>
        {meta && <div className="mt-1 text-[13px] font-semibold text-dim">{meta}</div>}
      </div>
      <button
        onClick={onToggle}
        disabled={disabled}
        role="checkbox"
        aria-checked={done}
        aria-label={`${done ? 'Ångra' : 'Klart i webbtools'}: ${plate}`}
        className="tap m-2 flex h-[max(56px,var(--h-btn))] w-[max(56px,var(--h-btn))] shrink-0 items-center justify-center rounded-[var(--radius)] border-2"
        style={done ? { background: color, borderColor: color, color: '#fff' } : { borderColor: color, color }}
      >
        <span className={done ? '' : 'opacity-40'}>
          <CheckIcon size={30} />
        </span>
      </button>
    </li>
  )
}
