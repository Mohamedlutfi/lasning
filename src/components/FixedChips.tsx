import { useState } from 'react'
import { FIXED_VEHICLES } from '../config/fixedVehicles'
import { store } from '../data/store'
import { feedbackTap } from '../lib/feedback'
import { QuickSheet } from './QuickSheet'
import { useSessionCtx } from './SessionContext'

/** Fasta fordon (Epoq, Tip-trailer): ett tryck lägger dem i listan, ett till tar bort dem. */
export function FixedChips({ sessionId }: { sessionId: string }) {
  const { quick, readOnly } = useSessionCtx()
  const [open, setOpen] = useState(false)
  const here = new Set(quick.filter((q) => q.state === 'here').map((q) => q.key))
  return (
    <>
    <div role="group" aria-label="Fasta fordon" className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-0.5">
      <button onClick={() => setOpen(true)} className="btn-primary tap h-[var(--h-cat)] shrink-0 rounded-[var(--radius)] px-4 text-[length:var(--fs-btn)] font-extrabold">
        Snabb
      </button>
      {FIXED_VEHICLES.map((v) => {
        const on = here.has(v.id)
        return (
          <button
            key={v.id}
            disabled={readOnly}
            aria-pressed={on}
            onClick={() => {
              feedbackTap()
              void store.setQuick(sessionId, v.id, on ? null : 'here')
            }}
            className={`tap h-[var(--h-cat)] shrink-0 rounded-[var(--radius)] border-2 px-4 text-[length:var(--fs-btn)] font-bold whitespace-nowrap ${
              on ? 'border-ok bg-ok text-ink' : 'border-line bg-panel text-white'
            } disabled:opacity-60`}
          >
            {on ? '✓ ' : ''}
            {v.label}
          </button>
        )
      })}
    </div>
    {open && <QuickSheet sessionId={sessionId} onClose={() => setOpen(false)} />}
    </>
  )
}
