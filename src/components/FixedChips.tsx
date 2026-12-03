import { useState } from 'react'
import { QuickSheet } from './QuickSheet'

/** En enda knapp som öppnar pop upen Snabb med de fasta fordonen (Epoq, Tip-trailer). */
export function FixedChips({ sessionId }: { sessionId: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)} className="btn-primary tap h-[var(--h-cat)] w-full rounded-[var(--radius)] text-[length:var(--fs-btn)] font-extrabold">
        Snabb
      </button>
      {open && <QuickSheet sessionId={sessionId} onClose={() => setOpen(false)} />}
    </>
  )
}
