import { FIXED_VEHICLES } from '../config/fixedVehicles'
import { store } from '../data/store'
import { feedbackTap } from '../lib/feedback'
import { CheckIcon, CloseIcon } from './Icons'
import { Modal } from './Modal'
import { useSessionCtx } from './SessionContext'

/** SNABB: pop up med fasta fordon. Ett tryck per fordon: ej markerad → på plats → ej här → ej markerad. */
export function QuickSheet({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const { quick, readOnly } = useSessionCtx()
  const stateOf = new Map(quick.map((q) => [q.key, q.state]))
  const here = quick.filter((q) => q.state === 'here').length
  const absent = quick.filter((q) => q.state === 'absent').length

  const cycle = (key: string) => {
    if (readOnly) return
    feedbackTap()
    const cur = stateOf.get(key)
    void store.setQuick(sessionId, key, cur === undefined ? 'here' : cur === 'here' ? 'absent' : null)
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[24px] leading-tight font-extrabold">Snabb</h2>
            <p className="mt-1 text-[15px] leading-snug">
              <span className="font-semibold text-ok">{here} på plats</span> · <span className="font-semibold text-alarm">{absent} ej här</span>
            </p>
          </div>
          <button onClick={onClose} className="btn-primary tap h-[var(--h-btn)] px-5 text-[length:var(--fs-btn)]">
            Klar
          </button>
        </div>

        {!readOnly && (
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => void store.setQuickMany(sessionId, FIXED_VEHICLES.map((v) => v.id), 'here')} className="tap h-[var(--h-btn)] rounded-[var(--radius)] bg-ok text-[length:var(--fs-btn)] font-extrabold text-ink">
              Alla på plats
            </button>
            <button onClick={() => void store.clearQuick(sessionId)} disabled={quick.length === 0} className="btn-ghost tap h-[var(--h-btn)] text-[length:var(--fs-btn)] disabled:opacity-40">
              Nollställ
            </button>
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
    </Modal>
  )
}
