import { useState } from 'react'
import { store } from '../data/store'
import { useSessions } from '../data/hooks'
import { unlockAudio } from '../lib/feedback'
import { useLayout, type Layout } from '../lib/settings'
import { clock } from '../lib/format'
import { ArrowIcon, LockIcon, TrashIcon } from './Icons'
import { ReceiveSheet } from './ReceiveSheet'

const LAYOUTS: { id: Layout; label: string; hint: string }[] = [
  { id: 'normal', label: 'Vanlig', hint: 'Standardstorlek' },
  { id: 'glove', label: 'Handske', hint: 'Extra stora knappar' },
]

export function Home({ onOpen, linkData }: { onOpen: (id: string) => void; linkData?: string }) {
  const sessions = useSessions()
  const [layout, setLayout] = useLayout()
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [receiveOpen, setReceiveOpen] = useState(!!linkData)

  const create = async () => {
    unlockAudio()
    const s = await store.createSession()
    onOpen(s.id)
  }

  return (
    <div className="h-full overflow-y-auto bg-ink">
      <div className="mx-auto flex min-h-full max-w-xl flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <header className="flex items-center justify-between py-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-accent font-mono text-[15px] font-extrabold text-white">L</span>
            <span className="text-[20px] font-bold tracking-tight">Låsning</span>
          </div>
          <span className="text-[13px] font-semibold text-dim">Elgiganten Jönköping</span>
        </header>

        <h1 className="mt-6 text-[30px] leading-[1.15] font-extrabold tracking-tight">
          Registrera allt som står
          <br />
          på området.
        </h1>
        <p className="mt-2 text-[16px] leading-snug text-dim">Trailers, bilar och containrar. Skanna skylten eller skriv in numret.</p>

        <button onClick={create} className="btn-primary tap mt-6 flex h-[var(--h-main)] w-full items-center justify-between px-5 text-[length:var(--fs-btn)]">
          <span className="text-[length:calc(var(--fs-btn)+4px)]">Ny låsning</span>
          <ArrowIcon size={26} />
        </button>

        <button onClick={() => setReceiveOpen(true)} className="btn-ghost tap mt-3 flex h-[var(--h-btn)] w-full items-center justify-center text-[length:var(--fs-btn)]">
          Ta emot låsning (länk eller fil)
        </button>

        <section className="surface mt-3 p-3" aria-label="Visning">
          <div className="mb-2 flex items-baseline justify-between px-1">
            <h2 className="text-[13px] font-bold tracking-wide text-dim uppercase">Visning</h2>
            <span className="text-[13px] text-dim">{LAYOUTS.find((l) => l.id === layout)?.hint}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-ink p-1" role="radiogroup" aria-label="Layout">
            {LAYOUTS.map((l) => (
              <button
                key={l.id}
                role="radio"
                aria-checked={layout === l.id}
                onClick={() => setLayout(l.id)}
                className={`tap h-[var(--h-btn)] rounded-[10px] text-[length:var(--fs-btn)] font-bold ${
                  layout === l.id ? 'bg-panel text-fg shadow-sm ring-1 ring-accent' : 'text-dim'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </section>

        {(() => {
          const active = sessions?.filter((s) => !s.endedAt) ?? []
          const ended = sessions?.filter((s) => s.endedAt) ?? []
          const item = (s: NonNullable<typeof sessions>[number]) => (
            <li key={s.id}>
              {confirmId === s.id ? (
                <div className="surface flex min-h-[var(--h-row)] items-stretch gap-2 p-2">
                  <button onClick={() => setConfirmId(null)} className="btn-ghost tap flex-1 text-[length:var(--fs-btn)]">
                    Avbryt
                  </button>
                  <button
                    onClick={() => {
                      setConfirmId(null)
                      void store.deleteSession(s.id)
                    }}
                    className="tap flex-1 rounded-[var(--radius)] bg-alarm text-[length:var(--fs-btn)] font-bold text-white"
                  >
                    Ta bort ({s.count})
                  </button>
                </div>
              ) : (
                <div className={`surface flex min-h-[var(--h-row)] items-stretch overflow-hidden ${s.endedAt ? 'opacity-80' : ''}`}>
                  <button onClick={() => onOpen(s.id)} className="tap flex flex-1 items-center justify-between gap-3 px-4 text-left">
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[length:calc(var(--fs-btn)+1px)] font-semibold">{s.name}</span>
                      </span>
                      {s.endedAt && (
                        <span className="mt-0.5 flex items-center gap-1.5 text-[13px] font-semibold text-dim">
                          <LockIcon size={14} />
                          Avslutad {clock(s.endedAt)}
                        </span>
                      )}
                    </span>
                    <span className={`rounded-full px-3 py-1 font-mono text-[15px] font-bold ${s.endedAt ? 'bg-raised text-dim' : 'bg-accent/15 text-accent'}`}>{s.count}</span>
                  </button>
                  <button onClick={() => setConfirmId(s.id)} aria-label={`Ta bort ${s.name}`} className="tap flex w-14 items-center justify-center border-l border-line text-dim">
                    <TrashIcon size={22} />
                  </button>
                </div>
              )}
            </li>
          )
          return (
            <div className="mt-7 flex-1 space-y-6">
              <section aria-label="Pågående låsningar">
                <div className="mb-2 flex items-baseline justify-between px-1">
                  <h2 className="text-[13px] font-bold tracking-wide text-dim uppercase">Pågående</h2>
                  {active.length > 0 && <span className="text-[13px] text-dim">{active.length} st</span>}
                </div>
                {sessions && active.length === 0 && <p className="surface px-4 py-6 text-center text-[16px] text-dim">Ingen pågående låsning. Tryck på Ny låsning när du börjar rundan.</p>}
                <ul className="space-y-2">{active.map(item)}</ul>
              </section>
              {ended.length > 0 && (
                <section aria-label="Avslutade låsningar">
                  <div className="mb-2 flex items-baseline justify-between px-1">
                    <h2 className="text-[13px] font-bold tracking-wide text-dim uppercase">Avslutade</h2>
                    <span className="text-[13px] text-dim">{ended.length} st</span>
                  </div>
                  <ul className="space-y-2">{ended.map(item)}</ul>
                </section>
              )}
            </div>
          )
        })()}
      </div>
      {receiveOpen && (
        <ReceiveSheet
          linkData={linkData}
          onDone={(id) => {
            setReceiveOpen(false)
            location.hash = `#/l/${id}/jamfor`
          }}
          onClose={() => {
            setReceiveOpen(false)
            if (linkData) location.hash = '#/'
          }}
        />
      )}
    </div>
  )
}
