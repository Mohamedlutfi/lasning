import { useEffect, useMemo, useState } from 'react'
import { store } from './store'
import type { CheckMark, Entry, PairDecisionRow, PaperItem, QuickMark, Session, SessionSummary } from './types'
import { comparePlates, type CompareResult } from '../lib/compare'
import { normalize } from '../lib/plates'

export function useSessions(): SessionSummary[] | undefined {
  const [v, setV] = useState<SessionSummary[]>()
  useEffect(() => store.watchSessions(setV), [])
  return v
}

export function useEntries(sessionId: string): Entry[] | undefined {
  const [v, setV] = useState<Entry[]>()
  useEffect(() => {
    setV(undefined)
    return store.watchEntries(sessionId, setV)
  }, [sessionId])
  return v
}

export function usePaper(sessionId: string): PaperItem[] | undefined {
  const [v, setV] = useState<PaperItem[]>()
  useEffect(() => {
    setV(undefined)
    return store.watchPaper(sessionId, setV)
  }, [sessionId])
  return v
}

export interface CompareState {
  ready: boolean
  hasPaper: boolean
  result: CompareResult
  checks: CheckMark[]
  paper: PaperItem[]
  /** Antal IN + UT som ännu inte är bockade, plus par att kontrollera. */
  remaining: number
  /** Antal skannade nummer i låsningen. */
  scannedCount: number
}

const EMPTY: CompareResult = { in: [], out: [], check: [], match: [] }

/** Jämförelsen uppdateras direkt när skannade nummer, pappers-listan, bockar eller par-beslut ändras. */
export function useCompare(sessionId: string): CompareState {
  const entries = useEntries(sessionId)
  const paper = usePaper(sessionId)
  const [checks, setChecks] = useState<CheckMark[]>()
  const [decisions, setDecisions] = useState<PairDecisionRow[]>()
  useEffect(() => {
    setChecks(undefined)
    setDecisions(undefined)
    const a = store.watchChecks(sessionId, setChecks)
    const b = store.watchDecisions(sessionId, setDecisions)
    return () => {
      a()
      b()
    }
  }, [sessionId])

  return useMemo(() => {
    const ready = !!entries && !!paper && !!checks && !!decisions
    if (!ready) return { ready, hasPaper: false, result: EMPTY, checks: [], paper: [], remaining: 0, scannedCount: 0 }
    const result = comparePlates(
      entries.map((e) => ({ id: e.id, plate: e.plate, category: e.category })),
      paper.map((p) => p.plate),
      decisions.map((d) => ({ scanned: d.scanned, paper: d.paper })),
    )
    const done = (action: 'in' | 'out', plate: string) => checks.some((c) => c.action === action && c.plate === plate && c.done)
    const remaining =
      result.in.filter((i) => !done('in', normalize(i.plate))).length + result.out.filter((p) => !done('out', p)).length + result.check.length
    return { ready, hasPaper: paper.length > 0, result, checks, paper, remaining, scannedCount: entries.length }
  }, [entries, paper, checks, decisions])
}

export function useQuick(sessionId: string): QuickMark[] | undefined {
  const [v, setV] = useState<QuickMark[]>()
  useEffect(() => {
    setV(undefined)
    return store.watchQuick(sessionId, setV)
  }, [sessionId])
  return v
}

/** Själva låsningen (namn, avslutad). undefined = laddar, null = finns inte. */
export function useSession(sessionId: string): Session | null | undefined {
  const [v, setV] = useState<Session | null>()
  useEffect(() => {
    setV(undefined)
    return store.watchSession(sessionId, (s) => setV(s ?? null))
  }, [sessionId])
  return v
}
