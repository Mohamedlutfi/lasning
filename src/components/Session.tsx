import { useEffect } from 'react'
import { FIXED_VEHICLES } from '../config/fixedVehicles'
import { clock } from '../lib/format'
import { CompareIcon, LockIcon, PaperIcon, ScanIcon, BoltIcon } from './Icons'
import { CompareTab } from './CompareTab'
import { PaperTab } from './PaperTab'
import { QuickTab } from './QuickTab'
import { Scanner } from './Scanner'
import { SessionProvider, useSessionCtx } from './SessionContext'
import { TabBar, type TabDef } from './TabBar'

export type SessionTab = 'skanna' | 'papper' | 'jamfor' | 'snabb'

interface Props {
  sessionId: string
  tab: SessionTab
  onTab: (t: SessionTab) => void
  onExit: () => void
}

/** En låsning: flikar för SKANNA, PAPPER, JÄMFÖR och SNABB. */
export function Session(props: Props) {
  return (
    <SessionProvider sessionId={props.sessionId}>
      <SessionInner {...props} />
    </SessionProvider>
  )
}

function SessionInner({ sessionId, tab, onTab, onExit }: Props) {
  const { session, readOnly, cmp, quick, reopenSession } = useSessionCtx()

  // Låsningen finns inte (borttagen): tillbaka till startsidan.
  useEffect(() => {
    if (session === null) onExit()
  }, [session, onExit])

  const unmarked = FIXED_VEHICLES.length - FIXED_VEHICLES.filter((v) => quick.some((q) => q.key === v.id)).length
  const all: Record<SessionTab, TabDef<SessionTab>> = {
    skanna: { id: 'skanna', label: 'Skanna', icon: <ScanIcon size={24} /> },
    papper: { id: 'papper', label: 'Papper', icon: <PaperIcon size={24} />, badge: cmp.paper.length },
    jamfor: { id: 'jamfor', label: 'Jämför', icon: <CompareIcon size={24} />, badge: cmp.hasPaper ? cmp.remaining : 0, badgeTone: 'alert' },
    snabb: { id: 'snabb', label: 'Snabb', icon: <BoltIcon size={24} />, badge: unmarked, badgeTone: 'alert' },
  }
  const tabs = ['skanna', 'papper', 'jamfor', 'snabb'].map((id) => all[id as SessionTab])

  return (
    <div className="flex h-full flex-col bg-ink">
      {readOnly && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-raised px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
          <span className="flex min-w-0 items-center gap-2 text-[14px] font-bold">
            <LockIcon size={18} />
            <span className="truncate">Avslutad {session?.endedAt ? clock(session.endedAt) : ''} · skrivskyddad</span>
          </span>
          <button onClick={() => void reopenSession()} className="btn-ghost tap h-[var(--h-btn)] shrink-0 px-4 text-[15px]">
            Öppna igen
          </button>
        </div>
      )}
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0">
          {tab === 'skanna' &&
            (readOnly ? (
              <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
                <LockIcon size={40} />
                <h2 className="text-[24px] leading-tight font-extrabold">Låsningen är avslutad</h2>
                <p className="max-w-sm text-[16px] leading-snug text-dim">Det går inte att skanna förrän du öppnar den igen.</p>
                <button onClick={() => void reopenSession()} className="btn-primary tap h-[var(--h-main)] w-full max-w-sm text-[length:calc(var(--fs-btn)+2px)]">
                  Öppna igen
                </button>
              </div>
            ) : (
              <Scanner sessionId={sessionId} onExit={onExit} />
            ))}
          {tab === 'papper' && <PaperTab sessionId={sessionId} onExit={onExit} />}
          {tab === 'jamfor' && <CompareTab sessionId={sessionId} cmp={cmp} onExit={onExit} onTab={onTab} />}
          {tab === 'snabb' && <QuickTab onExit={onExit} />}
        </div>
      </div>
      <TabBar tabs={tabs} value={tab} onChange={onTab} />
    </div>
  )
}
