import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { FIXED_VEHICLES } from '../config/fixedVehicles'
import { useCompare, useEntries, useQuick, useSession, type CompareState } from '../data/hooks'
import { store } from '../data/store'
import type { Entry, QuickMark, Session } from '../data/types'
import { CATEGORY_BY_ID } from '../lib/categories'
import { buildSections, buildSummaryText, type SummaryInput, type SummarySection } from '../lib/summary'
import { shareText, type ShareOutcome } from '../lib/share'
import { PrintView } from './PrintView'
import { ShareSheet } from './ShareSheet'
import { TransferSheet } from './TransferSheet'

interface Ctx {
  sessionId: string
  session: Session | null | undefined
  /** Avslutad låsning: allt är skrivskyddat. */
  readOnly: boolean
  cmp: CompareState
  quick: QuickMark[]
  entries: Entry[]
  openTransfer: () => void
  summaryText: string
  sections: SummarySection[]
  /** Direkt delning (delningsblad → urklipp → visa text). Returnerar utfallet så att anroparen kan visa bekräftelse. */
  sendToGuard: () => Promise<ShareOutcome>
  openShare: () => void
  openPrint: () => void
  endSession: () => Promise<void>
  reopenSession: () => Promise<void>
}

const SessionCtx = createContext<Ctx | null>(null)

export function useSessionCtx(): Ctx {
  const c = useContext(SessionCtx)
  if (!c) throw new Error('useSessionCtx utanför SessionProvider')
  return c
}

export function SessionProvider({ sessionId, children }: { sessionId: string; children: ReactNode }) {
  const session = useSession(sessionId)
  const cmp = useCompare(sessionId)
  const quickRows = useQuick(sessionId)
  const quick = useMemo(() => quickRows ?? [], [quickRows])
  const entriesRows = useEntries(sessionId)
  const entries = useMemo(() => entriesRows ?? [], [entriesRows])
  const [transferOpen, setTransferOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)
  const [manual, setManual] = useState(false)

  const input: SummaryInput = useMemo(
    () => ({
      date: new Date(session?.createdAt ?? Date.now()),
      compare: cmp.result,
      hasPaper: cmp.hasPaper,
      checks: cmp.checks,
      quick: quick.map((q) => ({ key: q.key, state: q.state })),
      vehicles: FIXED_VEHICLES,
      scannedCount: cmp.scannedCount,
      paperCount: cmp.paper.length,
      categoryLabel: (c) => CATEGORY_BY_ID[c as keyof typeof CATEGORY_BY_ID]?.label ?? c,
    }),
    [session?.createdAt, cmp, quick],
  )
  const summaryText = useMemo(() => buildSummaryText(input), [input])
  const sections = useMemo(() => buildSections(input), [input])

  const value: Ctx = {
    sessionId,
    session,
    readOnly: !!session?.endedAt,
    cmp,
    quick,
    entries,
    openTransfer: () => setTransferOpen(true),
    summaryText,
    sections,
    sendToGuard: async () => {
      const r = await shareText(summaryText, `Låsning ${session?.name ?? ''}`.trim())
      if (r === 'manual') {
        setManual(true)
        setShareOpen(true)
      }
      return r
    },
    openShare: () => {
      setManual(false)
      setShareOpen(true)
    },
    openPrint: () => setPrintOpen(true),
    endSession: () => store.endSession(sessionId),
    reopenSession: () => store.reopenSession(sessionId),
  }

  return (
    <SessionCtx.Provider value={value}>
      {children}
      {transferOpen && <TransferSheet sessionId={sessionId} onClose={() => setTransferOpen(false)} />}
      {shareOpen && <ShareSheet text={summaryText} manualFallback={manual} onTransfer={() => { setShareOpen(false); setTransferOpen(true) }} onPrint={() => { setShareOpen(false); setPrintOpen(true) }} onClose={() => setShareOpen(false)} />}
      {printOpen && <PrintView input={input} sessionName={session?.name ?? ''} sections={sections} onClose={() => setPrintOpen(false)} />}
    </SessionCtx.Provider>
  )
}
