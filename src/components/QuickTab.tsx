import { useEffect, useState } from 'react'
import { FIXED_VEHICLES } from '../config/fixedVehicles'
import { store } from '../data/store'
import { feedbackTap } from '../lib/feedback'
import { BackIcon, CheckIcon, CloseIcon, ShareIcon } from './Icons'
import { useSessionCtx } from './SessionContext'

/**
 * SNABB: fasta fordon (Epoq 1–6, Tip-trailer) som är på plats eller inte. De jämförs inte med papperslistan.
 * Listan kommer från src/config/fixedVehicles.ts.
 */
export function QuickTab({ onExit }: { onExit: () => void }) {
  const { sessionId, session, readOnly, quick, openShare } = useSessionCtx()
  const [confirmClear, setConfirmClear] = useState(false)
  const stateOf = new Map(quick.map((q) => [q.key, q.state]))
  const done = FIXED_VEHICLES.filter((v) => stateOf.has(v.id)).length
  const here = quick.filter((q) => q.state === 'here').length
  const absent = quick.filter((q) => q.state === 'absent').length

  useEffect(() => setConfirmClear(false), [quick.length])

  /** Ett tryck per fordon: ej markerad → på plats → ej här → ej markerad. */
  const cycle = (key: string) => {
    if (readOnly) return
    feedbackTap()
    const cur = stateOf.get(key)
    void store.setQuick(sessionId, key, cur === undefined ? 'here' : cur === 'here' ? 'absent' : null)
  }

  return (
    <div className="flex h-full flex-col bg-ink">
      <header className="flex shrink-0 items-center gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <button onClick={onExit} aria-label="Tillbaka till startsidan" className="btn-ghost tap flex h-[var(--h-bar)] w-[var(--h-bar)] shrink-0 items-center justify-center">
          <BackIcon size={24} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-[20px] leading-tight font-extrabold">Snabb</h1>
          <p className="truncate text-[13px] text-dim">{session?.name} · fasta fordon</p>
        </div>
        <button onClick={openShare} aria-label="Dela med vakten" className="btn-ghost tap flex h-[var(--h-bar)] w-[var(--h-bar)] shrink-0 items-center justify-center">
          <ShareIcon size={22} />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-4">
        <div className="surface flex items-center justify-between p-4">
          <div>
            <div className="font-mono text-[38px] leading-none font-extrabold">
              <span className={done === FIXED_VEHICLES.length ? 'text-ok' : 'text-white'}>{done}</span>
              <span className="text-dim"> / {FIXED_VEHICLES.length}</span>
            </div>
            <div className="mt-1 text-[14px] font-bold tracking-wide text-dim uppercase">klara</div>
          </div>
          <div className="text-right text-[15px] leading-snug font-semibold">
            <div className="text-ok">{here} på plats</div>
            <div className="text-alarm">{absent} ej här</div>
          </div>
        </div>

        {!readOnly && (
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => void store.setQuickMany(sessionId, FIXED_VEHICLES.map((v) => v.id), 'here')}
              className="tap h-[var(--h-btn)] rounded-[var(--radius)] bg-ok text-[length:var(--fs-btn)] font-extrabold text-ink"
            >
              Alla på plats
            </button>
            {confirmClear ? (
              <div className="grid grid-cols-2 gap-1.5">
                <button onClick={() => setConfirmClear(false)} className="btn-ghost tap h-[var(--h-btn)] text-[15px]">
                  Avbryt
                </button>
                <button
                  onClick={() => {
                    setConfirmClear(false)
                    void store.clearQuick(sessionId)
                  }}
                  className="tap h-[var(--h-btn)] rounded-[var(--radius)] bg-alarm text-[15px] font-bold text-white"
                >
                  Ja, rensa
                </button>
              </div>
            ) : (
              <button onClick={() => setConfirmClear(true)} disabled={quick.length === 0} className="btn-ghost tap h-[var(--h-btn)] text-[length:var(--fs-btn)] disabled:opacity-40">
                Nollställ
              </button>
            )}
          </div>
        )}

        <ul className="space-y-2">
          {FIXED_VEHICLES.map((v) => {
            const st = stateOf.get(v.id)
            return (
              <li key={v.id}>
                <button
                  onClick={() => cycle(v.id)}
                  disabled={readOnly}
                  aria-label={`${v.label}: ${st === 'here' ? 'på plats' : st === 'absent' ? 'ej här' : 'ej markerad'}. Tryck för att ändra.`}
                  className={`tap flex h-[var(--h-main)] w-full items-center justify-between gap-3 rounded-[var(--radius)] border-2 px-4 text-left disabled:opacity-60 ${
                    st === 'here' ? 'border-ok bg-ok text-ink' : st === 'absent' ? 'border-alarm bg-alarm text-white' : 'border-line bg-panel text-white'
                  }`}
                >
                  <span className="text-[length:calc(var(--fs-btn)+5px)] leading-none font-extrabold">{v.label}</span>
                  <span className="flex items-center gap-2 text-[length:var(--fs-btn)] font-extrabold">
                    {st === 'here' && <CheckIcon size={24} />}
                    {st === 'absent' && <CloseIcon size={22} />}
                    {st === 'here' ? 'PÅ PLATS' : st === 'absent' ? 'EJ HÄR' : <span className="text-dim">Tryck</span>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
